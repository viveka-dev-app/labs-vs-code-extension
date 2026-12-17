import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { curlFetcher, launchEnvironment, nodeFetcher, OllamaProvider, OpenRouterProvider, ProviderError, type Fetcher } from '../../providers/provider';

function fake(status: number, value: unknown): Fetcher { return (async () => ({ ok: status === 200, status, json: async () => value })) as unknown as Fetcher; }
const catalogue = { data: [{ id: 'sample:free', pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools', 'response_format'] }, { id: 'sample:paid', pricing: { prompt: '0.001', completion: '0.002' } }] };
test('provider models expose pricing and capabilities without hardcoded names', async () => {
  const provider = new OpenRouterProvider(fake(200, catalogue));
  const list = await provider.listModels('test-key');
  assert.equal(list[0].free, true); assert.equal(list[0].tools, true); assert.equal(list[0].json, true);
  assert.equal(list[1].free, false); assert.equal(list[1].promptPrice, 0.001);
});
test('authentication, rate limits, and missing configuration are classified', async () => {
  await assert.rejects(new OpenRouterProvider(fake(200, catalogue)).listModels(), (e: unknown) => e instanceof ProviderError && e.kind === 'auth');
  for (const [status, kind] of [[400, 'invalid'], [401, 'auth'], [402, 'credits'], [422, 'invalid'], [429, 'rate'], [404, 'missing'], [503, 'server']] as const)
    await assert.rejects(new OpenRouterProvider(fake(status, {})).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === kind && e.message.includes(`HTTP ${status}`));
});
test('timeout and network errors contain no key', async () => {
  const failing = (() => { throw new Error('test-key secret transport'); }) as unknown as Fetcher;
  await assert.rejects(new OpenRouterProvider(failing).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'network' && !e.message.includes('test-key'));
  const timeout = (() => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }) as unknown as Fetcher;
  await assert.rejects(new OpenRouterProvider(timeout).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'timeout');
});
test('chat test distinguishes embedded provider errors and empty model output', async () => {
  await assert.rejects(new OpenRouterProvider(fake(200, { error: { message: 'provider failure' } })).infer('sample:free', 'test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'server' && !e.message.includes('provider failure'));
  await assert.rejects(new OpenRouterProvider(fake(200, { choices: [{ error: { message: 'upstream failure' }, message: { content: null } }] })).infer('sample:free', 'test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'server');
  await assert.rejects(new OpenRouterProvider(fake(200, { choices: [{ message: { content: null } }] })).infer('sample:free', 'test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'invalid' && e.message.includes('text chat model'));
});
test('node transport reads JSON without VS Code fetch and maps HTTP status', async () => {
  const server = createServer((req, res) => { res.writeHead(req.url === '/ok' ? 200 : 404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [], path: req.url })); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as { port: number }).port;
    const signal = new AbortController().signal;
    const ok = await nodeFetcher(`http://127.0.0.1:${port}/ok`, { method: 'GET', headers: {}, signal });
    assert.equal(ok.ok, true); assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { data: [], path: '/ok' });
    const missing = await nodeFetcher(`http://127.0.0.1:${port}/missing`, { method: 'GET', headers: {}, signal });
    assert.equal(missing.ok, false); assert.equal(missing.status, 404);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
test('node transport rejects promptly when an in-flight request is aborted', async () => {
  const server = createServer(() => { /* Hold the response open until cancellation. */ });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as { port: number }).port;
    const controller = new AbortController();
    const pending = nodeFetcher(`http://127.0.0.1:${port}/`, { method: 'GET', headers: {}, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === 'AbortError');
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
test('Windows curl model transport sends the key through stdin and reads status', { skip: process.platform !== 'win32' }, async () => {
  let receivedAuthorization: string | undefined;
  const server = createServer((req, res) => {
    receivedAuthorization = req.headers.authorization;
    res.writeHead(req.headers.authorization === 'Bearer test-key' ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'sample:free' }] }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as { port: number }).port;
    const response = await curlFetcher(`http://127.0.0.1:${port}/models`, { method: 'GET', headers: { Authorization: 'Bearer test-key' }, signal: new AbortController().signal });
    assert.equal(response.status, 200, `received authorization: ${receivedAuthorization ?? 'none'}`);
    assert.deepEqual(await response.json(), { data: [{ id: 'sample:free' }] });
    const unauthorized = await curlFetcher(`http://127.0.0.1:${port}/models`, { method: 'GET', headers: { Authorization: 'Bearer wrong' }, signal: new AbortController().signal });
    assert.equal(unauthorized.status, 401);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
test('Windows curl sends chat JSON and key through stdin', { skip: process.platform !== 'win32' }, async () => {
  const body = JSON.stringify({ model: 'sample:free', messages: [{ role: 'user', content: 'Quote " and newline\n here' }] });
  let receivedBody = '';
  let receivedAuthorization: string | undefined;
  const server = createServer((req, res) => {
    receivedAuthorization = req.headers.authorization;
    assert.equal(req.method, 'POST');
    assert.equal(req.headers['content-type'], 'application/json');
    req.setEncoding('utf8');
    req.on('data', chunk => { receivedBody += String(chunk); });
    req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })); });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as { port: number }).port;
    const response = await curlFetcher(`http://127.0.0.1:${port}/chat/completions`, { method: 'POST', headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' }, body, signal: new AbortController().signal });
    assert.equal(response.status, 200);
    assert.equal(receivedAuthorization, 'Bearer test-key');
    assert.equal(receivedBody, body);
    assert.deepEqual(await response.json(), { choices: [{ message: { content: 'OK' } }] });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
test('switching providers and deterministic launches keep credentials isolated', async () => {
  const source = { VIVEKA_API_KEY: 'old', OPENAI_API_KEY: 'other', PATH: 'bin' };
  const clean = launchEnvironment(source); assert.equal(clean.VIVEKA_API_KEY, null); assert.equal(clean.OPENAI_API_KEY, null);
  const remote = launchEnvironment(source, new OpenRouterProvider(fake(200, catalogue)), 'sample:free', 'test-key');
  const local = launchEnvironment(source, new OllamaProvider(fake(200, catalogue)), 'local-tag', 'ollama');
  assert.equal(remote.VIVEKA_API_KEY, 'test-key'); assert.equal(local.VIVEKA_API_KEY, 'ollama'); assert.equal(local.VIVEKA_MODEL, 'local-tag');
});
