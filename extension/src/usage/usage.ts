import { TraceEvent, Usage } from '../trace/types';

export interface UsageAttempt { invocationId: string; attemptId: string; usage: Usage; revision: number }
export interface UsageSummary {
  attemptsWithUsage: number;
  totalAttempts: number;
  coverage: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  byModel: Record<string, { provider: string; model: string; attempts: number; inputTokens: number; outputTokens: number; totalTokens: number; costUsd: number | null }>;
}

export function collectUsage(events: TraceEvent[]): UsageAttempt[] {
  const byAttempt = new Map<string, UsageAttempt>();
  for (const e of events) {
    if (e.type !== 'usage.updated') continue;
    const key = `${e.invocationId}:${e.attemptId}`;
    const existing = byAttempt.get(key);
    if (!existing || e.revision > existing.revision) {
      byAttempt.set(key, { invocationId: e.invocationId, attemptId: e.attemptId, usage: e.usage, revision: e.revision });
    }
  }
  return [...byAttempt.values()];
}

export function summarizeUsage(events: TraceEvent[]): UsageSummary {
  const usageAttempts = collectUsage(events);
  const llmAttempts = new Set((events.filter(e => e.type === 'invocation.started' && e.targetId.startsWith('llm')).map(e => e.attemptId)));
  const totalAttempts = llmAttempts.size || usageAttempts.length;
  const summary: UsageSummary = {
    attemptsWithUsage: usageAttempts.length,
    totalAttempts,
    coverage: `${usageAttempts.length}/${totalAttempts} attempts reported usage`,
    inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0,
    byModel: {},
  };
  for (const a of usageAttempts) {
    const u = a.usage;
    const input = u.inputTokens ?? 0;
    const output = u.outputTokens ?? 0;
    const reasoning = u.reasoningTokens ?? 0;
    const cachedRead = u.cachedReadTokens ?? 0;
    const cacheWrite = u.cacheWriteTokens ?? 0;
    const total = u.totalTokens ?? (input + output);
    summary.inputTokens += input;
    summary.outputTokens += output;
    summary.reasoningTokens += reasoning;
    summary.cachedReadTokens += cachedRead;
    summary.cacheWriteTokens += cacheWrite;
    summary.totalTokens += total;
    const key = `${u.provider}/${u.model}`;
    if (!summary.byModel[key]) summary.byModel[key] = { provider: u.provider, model: u.model, attempts: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: null };
    const m = summary.byModel[key];
    m.attempts += 1;
    m.inputTokens += input;
    m.outputTokens += output;
    m.totalTokens += total;
  }
  return summary;
}