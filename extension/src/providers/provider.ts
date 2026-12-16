export type ProviderId = 'ollama' | 'openrouter';
export interface ModelInfo { id: string; contextLength?: number; promptPrice?: number; completionPrice?: number; tools?: boolean; json?: boolean; free: boolean }
export interface Usage { promptTokens?: number; completionTokens?: number; cost?: number; currency?: string }
export interface InferenceResult { text: string; usage?: Usage }
export interface LLMProvider {
  readonly id: ProviderId;
  readonly baseUrl: string;
  listModels(key?: string): Promise<ModelInfo[]>;
  infer(model: string, key?: string): Promise<InferenceResult>;
}
export class ProviderError extends Error { constructor(readonly kind: 'auth'|'credits'|'rate'|'missing'|'timeout'|'network'|'server'|'invalid', message: string) { super(message); } }
import * as http from 'node:http';
import * as https from 'node:https';
export interface HttpResponse { ok: boolean; status: number; json(): Promise<unknown> }
export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<HttpResponse>;
// VS Code replaces the global fetch in the extension host for proxy support. Some profiles hang on that path and ignore abort signals, so providers use Node HTTP directly.
export const nodeFetcher: Fetcher = (url, init) => new Promise((resolve, reject) => {
  const target = new URL(url);
  const client = target.protocol === 'https:' ? https : target.protocol === 'http:' ? http : undefined;
  if (!client) { reject(new Error('Unsupported protocol.')); return; }
  let settled = false;
  const cleanup = (): void => { init.signal.removeEventListener('abort', onAbort); };
  const settle = (fn: () => void): void => { if (settled) return; settled = true; cleanup(); fn(); };
  const req = client.request(target, { method: init.method, headers: init.headers }, response => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('error', error => settle(() => reject(error)));
    response.on('end', () => {
      const status = response.statusCode ?? 0;
      settle(() => resolve({
        ok: status >= 200 && status < 300,
        status,
        json: async () => JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
      }));
    });
  });
  const onAbort = (): void => { req.destroy(Object.assign(new Error('aborted'), { name: 'AbortError' })); };
  init.signal.addEventListener('abort', onAbort);
  if (init.signal.aborted) onAbort();
  req.on('error', error => settle(() => reject(error)));
  req.setTimeout(15000, () => req.destroy(Object.assign(new Error('timeout'), { name: 'AbortError' })));
  req.end(init.body);
});
async function request(fetcher: Fetcher, url: string, key?: string, body?: object): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetcher(url, { method: body ? 'POST' : 'GET', signal: controller.signal,
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) {
      const kind = response.status === 401 || response.status === 403 ? 'auth' : response.status === 402 ? 'credits' : response.status === 429 ? 'rate' : response.status === 404 ? 'missing' : 'server';
      throw new ProviderError(kind, ({ auth: 'Authentication failed. Check your personal API key.', credits: 'Provider reports insufficient credits.', rate: 'Provider rate limit reached. Retry later or select another model manually.', missing: 'Selected model or endpoint is unavailable.', server: 'Provider request failed. Check provider status and retry.' })[kind]);
    }
    return await response.json() as unknown;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw new ProviderError('timeout', 'Provider timed out. Check connectivity and retry.');
    throw new ProviderError('network', 'Could not reach provider. Check network or local service.');
  } finally { clearTimeout(timer); }
}
function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' ? value as Record<string, unknown> : {}; }
function models(value: unknown): ModelInfo[] {
  const data = record(value).data;
  if (!Array.isArray(data)) throw new ProviderError('invalid', 'Provider returned an invalid model list.');
  return data.map(item => {
    const m = record(item), pricing = record(m.pricing), architecture = record(m.architecture);
    const id = m.id;
    if (typeof id !== 'string' || !id) throw new ProviderError('invalid', 'Provider returned a model without an ID.');
    const promptPrice = Number(pricing.prompt), completionPrice = Number(pricing.completion);
    const modalities = architecture.output_modalities;
    const supported = m.supported_parameters;
    return { id, contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
      promptPrice: Number.isFinite(promptPrice) ? promptPrice : undefined, completionPrice: Number.isFinite(completionPrice) ? completionPrice : undefined,
      free: id.endsWith(':free') || (pricing.prompt !== undefined && pricing.completion !== undefined && promptPrice === 0 && completionPrice === 0),
      tools: Array.isArray(supported) ? supported.includes('tools') : undefined,
      json: Array.isArray(supported) ? supported.includes('response_format') : Array.isArray(modalities) ? undefined : undefined };
  });
}
function result(value: unknown): InferenceResult {
  const r = record(value), choices = r.choices, usage = record(r.usage);
  const message = Array.isArray(choices) ? record(record(choices[0]).message) : {};
  if (typeof message.content !== 'string' && !Array.isArray(message.tool_calls)) throw new ProviderError('invalid', 'Provider returned no chat response.');
  return { text: typeof message.content === 'string' ? message.content : '[tool response]', usage: {
    promptTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : undefined,
    completionTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : undefined,
    cost: typeof usage.cost === 'number' ? usage.cost : undefined, currency: 'USD' } };
}
export class OllamaProvider implements LLMProvider {
  readonly id = 'ollama'; readonly baseUrl = 'http://127.0.0.1:11434/v1';
  constructor(private readonly fetcher: Fetcher = nodeFetcher) {}
  async listModels(): Promise<ModelInfo[]> { return models(await request(this.fetcher, `${this.baseUrl}/models`)); }
  async infer(model: string): Promise<InferenceResult> { return result(await request(this.fetcher, `${this.baseUrl}/chat/completions`, 'ollama', { model, messages: [{ role: 'user', content: 'Reply OK.' }], max_tokens: 8 })); }
}
export class OpenRouterProvider implements LLMProvider {
  readonly id = 'openrouter'; readonly baseUrl = 'https://openrouter.ai/api/v1';
  constructor(private readonly fetcher: Fetcher = nodeFetcher) {}
  async listModels(key?: string): Promise<ModelInfo[]> { if (!key) throw new ProviderError('auth', 'Configure your personal OpenRouter API key.'); return models(await request(this.fetcher, `${this.baseUrl}/models`, key)); }
  async infer(model: string, key?: string): Promise<InferenceResult> { if (!key) throw new ProviderError('auth', 'Configure your personal OpenRouter API key.'); return result(await request(this.fetcher, `${this.baseUrl}/chat/completions`, key, { model, messages: [{ role: 'user', content: 'Reply OK.' }], max_tokens: 8 })); }
}
export function launchEnvironment(source: NodeJS.ProcessEnv, provider?: LLMProvider, model?: string, key?: string): Record<string, string | null> {
  const env: Record<string, string | null> = {};
  for (const [name] of Object.entries(source)) if (/^VIVEKA_|.*(?:KEY|TOKEN|SECRET|PASSWORD|AUTH|CREDENTIAL)$/i.test(name)) env[name] = null;
  env.VIVEKA_CAPTURE = '0';
  if (provider && model && key) { env.VIVEKA_BASE_URL = provider.baseUrl; env.VIVEKA_MODEL = model; env.VIVEKA_API_KEY = key; }
  return env;
}
