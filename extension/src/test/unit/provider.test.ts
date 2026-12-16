import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { launchEnvironment, nodeFetcher, OllamaProvider, OpenRouterProvider, ProviderError, type Fetcher } from '../../providers/provider';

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
  for (const [status, kind] of [[401, 'auth'], [402, 'credits'], [429, 'rate'], [404, 'missing']] as const)
    await assert.rejects(new OpenRouterProvider(fake(status, {})).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === kind);
});
test('timeout and network errors contain no key', async () => {
  const failing = (() => { throw new Error('test-key secret transport'); }) as unknown as Fetcher;
  await assert.rejects(new OpenRouterProvider(failing).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'network' && !e.message.includes('test-key'));
  const timeout = (() => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }) as unknown as Fetcher;
  await assert.rejects(new OpenRouterProvider(timeout).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'timeout');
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
test('switching providers and deterministic launches keep credentials isolated', async () => {
  const source = { VIVEKA_API_KEY: 'old', OPENAI_API_KEY: 'other', PATH: 'bin' };
  const clean = launchEnvironment(source); assert.equal(clean.VIVEKA_API_KEY, null); assert.equal(clean.OPENAI_API_KEY, null);
  const remote = launchEnvironment(source, new OpenRouterProvider(fake(200, catalogue)), 'sample:free', 'test-key');
  const local = launchEnvironment(source, new OllamaProvider(fake(200, catalogue)), 'local-tag', 'ollama');
  assert.equal(remote.VIVEKA_API_KEY, 'test-key'); assert.equal(local.VIVEKA_API_KEY, 'ollama'); assert.equal(local.VIVEKA_MODEL, 'local-tag');
});
