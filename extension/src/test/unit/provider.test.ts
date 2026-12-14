import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { launchEnvironment, OllamaProvider, OpenRouterProvider, ProviderError } from '../../providers/provider';

function fake(status: number, value: unknown): typeof fetch { return (async () => ({ ok: status === 200, status, json: async () => value })) as unknown as typeof fetch; }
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
  const failing = (() => { throw new Error('test-key secret transport'); }) as unknown as typeof fetch;
  await assert.rejects(new OpenRouterProvider(failing).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'network' && !e.message.includes('test-key'));
  const timeout = (() => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }) as unknown as typeof fetch;
  await assert.rejects(new OpenRouterProvider(timeout).listModels('test-key'), (e: unknown) => e instanceof ProviderError && e.kind === 'timeout');
});
test('switching providers and deterministic launches keep credentials isolated', async () => {
  const source = { VIVEKA_API_KEY: 'old', OPENAI_API_KEY: 'other', PATH: 'bin' };
  const clean = launchEnvironment(source); assert.equal(clean.VIVEKA_API_KEY, null); assert.equal(clean.OPENAI_API_KEY, null);
  const remote = launchEnvironment(source, new OpenRouterProvider(fake(200, catalogue)), 'sample:free', 'test-key');
  const local = launchEnvironment(source, new OllamaProvider(fake(200, catalogue)), 'local-tag', 'ollama');
  assert.equal(remote.VIVEKA_API_KEY, 'test-key'); assert.equal(local.VIVEKA_API_KEY, 'ollama'); assert.equal(local.VIVEKA_MODEL, 'local-tag');
});
