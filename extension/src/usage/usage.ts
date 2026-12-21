import type { RunInfo, TraceEvent, Usage } from '../trace/types';
import { estimateAttemptCost, findPricing, costUnitsToUsd, PricingRegistry, PricingEntry, PricingProviderRule } from '../cost/pricing';

export interface UsageAttempt { invocationId: string; attemptId: string; usage: Usage; revision: number; firstTimestampMs: number }

export interface UsageAttemptView {
  invocationId: string;
  attemptId: string;
  revision: number;
  provider: string;
  model: string;
  requestedModel?: string;
  requestId?: string;
  pricingTier: string;
  modality: string;
  billingBuckets?: { kind: string; tokens: number }[];
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  cachedReadTokens: number | null;
  cacheWriteTokens: number | null;
  totalTokens: number | null;
  totalDerived: boolean;
  missingFields: string[];
  qualityIssues: string[];
  source: Usage['source'];
  completeness: Usage['completeness'];
  durationMs?: number;
  costUsd: number | null;
  costUnits: string | null;
  costStatus: 'priced' | 'zero_local' | 'unavailable';
  costReason?: string;
  uncachedAssumption: boolean;
  pricing?: { registryVersion: string; asOf: string; sourceUrl: string; tier: string; modality: string; currency: string; fixture: boolean };
}

export interface UsageModelSummary {
  provider: string; model: string; attempts: number; pricedAttempts: number; unpricedAttempts: number;
  inputTokens: number; outputTokens: number; reasoningTokens: number; cachedReadTokens: number; cacheWriteTokens: number; totalTokens: number;
  missingInputAttempts: number; missingOutputAttempts: number; missingReasoningAttempts: number;
  knownCostUsd: number | null; costStatus: 'complete' | 'partial' | 'unavailable';
}

export interface UsageSummary {
  registryVersion: string;
  pricingAsOf: string | null;
  currency: string;
  attemptsWithUsage: number;
  totalAttempts: number;
  logicalCalls: number;
  coverage: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  missingFieldCounts: Record<string, number>;
  byModel: Record<string, UsageModelSummary>;
  attempts: UsageAttemptView[];
  pricedAttempts: number;
  unpricedAttempts: number;
  unattributedAttempts: number;
  costStatus: 'complete' | 'partial' | 'unavailable' | 'none';
  totalCostUsd: number | null;
  knownCostUsd: number | null;
  costProvenance: string;
  dataQuality: string[];
}

/**
 * Deduplicate cumulative usage revisions per attempt. Highest revision wins;
 * duplicate or late lower revisions are ignored and never summed twice.
 */
export function collectUsage(events: readonly TraceEvent[]): UsageAttempt[] {
  const byAttempt = new Map<string, UsageAttempt>();
  for (const event of events) {
    if (event.type !== 'usage.updated') continue;
    const key = `${event.invocationId}:${event.attemptId}`;
    const existing = byAttempt.get(key);
    if (!existing) {
      byAttempt.set(key, { invocationId: event.invocationId, attemptId: event.attemptId, usage: event.usage, revision: event.revision, firstTimestampMs: event.timestampMs });
      continue;
    }
    if (event.revision > existing.revision) {
      existing.usage = event.usage;
      existing.revision = event.revision;
    }
  }
  return [...byAttempt.values()];
}

function isLlmComponent(id: string, kinds: Map<string, string>): boolean {
  const kind = kinds.get(id);
  return kind === 'llm' || kind === 'model' || (!kind && (id === 'llm' || id === 'shared' || id.endsWith('-llm')));
}

function validTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function validateAttempt(usage: Usage): { issues: string[]; missing: string[]; totalDerived: boolean } {
  const issues: string[] = [];
  const missing: string[] = [];
  const fields: Array<[string, number | null]> = [
    ['inputTokens', usage.inputTokens], ['outputTokens', usage.outputTokens], ['reasoningTokens', usage.reasoningTokens],
    ['cachedReadTokens', usage.cachedReadTokens], ['cacheWriteTokens', usage.cacheWriteTokens], ['totalTokens', usage.totalTokens],
  ];
  for (const [name, value] of fields) {
    if (value === null || value === undefined) missing.push(name);
    else if (!validTokenCount(value)) issues.push(`${name} is not a valid non-negative integer token count.`);
  }
  const input = validTokenCount(usage.inputTokens) ? usage.inputTokens : null;
  const output = validTokenCount(usage.outputTokens) ? usage.outputTokens : null;
  const reasoning = validTokenCount(usage.reasoningTokens) ? usage.reasoningTokens : null;
  const cachedRead = validTokenCount(usage.cachedReadTokens) ? usage.cachedReadTokens : null;
  const cacheWrite = validTokenCount(usage.cacheWriteTokens) ? usage.cacheWriteTokens : null;
  const total = validTokenCount(usage.totalTokens) ? usage.totalTokens : null;
  if (reasoning !== null && output !== null && reasoning > output) issues.push('Reasoning tokens exceed output tokens.');
  if (cachedRead !== null && input !== null && cachedRead > input) issues.push('Cached read tokens exceed input tokens.');
  if (cacheWrite !== null && input !== null && cacheWrite > input) issues.push('Cache write tokens exceed input tokens.');
  if (cachedRead !== null && cacheWrite !== null && input !== null && cachedRead + cacheWrite > input) issues.push('Cache read and write tokens together exceed input tokens.');
  if (input !== null && total !== null && input > total) issues.push('Input tokens exceed total tokens.');
  if (output !== null && total !== null && output > total) issues.push('Output tokens exceed total tokens.');
  if (reasoning !== null && total !== null && reasoning > total) issues.push('Reasoning tokens exceed total tokens.');
  if (cachedRead !== null && total !== null && cachedRead > total) issues.push('Cached read tokens exceed total tokens.');
  if (cacheWrite !== null && total !== null && cacheWrite > total) issues.push('Cache write tokens exceed total tokens.');
  if (cachedRead !== null && cacheWrite !== null && total !== null && cachedRead + cacheWrite > total) issues.push('Cache read and write tokens together exceed total tokens.');
  const totalDerived = (usage.totalTokens === null || !validTokenCount(usage.totalTokens)) && input !== null && output !== null;
  if (total !== null && input !== null && output !== null && total !== input + output) issues.push('Provider reported total tokens differ from input + output.');
  return { issues, missing, totalDerived };
}

export function summarizeUsage(events: readonly TraceEvent[], registry?: PricingRegistry | null, run?: RunInfo | null): UsageSummary {
  const attempts = collectUsage(events);
  const kinds = new Map<string, string>();
  if (run?.topology?.components) for (const component of run.topology.components) kinds.set(component.id, component.kind);
  for (const event of events) if (event.type === 'component.discovered') kinds.set(event.component.id, event.component.kind);
  const llmAttemptIds = new Set<string>();
  const logicalCallIds = new Set<string>();
  for (const event of events) {
    if (event.type === 'invocation.started' && isLlmComponent(event.targetId, kinds)) {
      llmAttemptIds.add(event.attemptId);
      logicalCallIds.add(event.invocationId);
    }
  }
  for (const attempt of attempts) {
    llmAttemptIds.add(attempt.attemptId);
    logicalCallIds.add(attempt.invocationId);
  }
  const totalAttempts = llmAttemptIds.size;
  const attemptsWithUsage = attempts.length;
  const missingFieldCounts: Record<string, number> = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0 };
  const summary: UsageSummary = {
    registryVersion: registry?.registryVersion ?? 'unavailable',
    pricingAsOf: registry?.asOf ?? (registry?.entries?.length ? [...new Set(registry.entries.map(e => e.asOf))].sort().at(-1) ?? null : null),
    currency: registry?.currency ?? 'USD',
    attemptsWithUsage, totalAttempts, logicalCalls: logicalCallIds.size,
    coverage: `${attemptsWithUsage}/${totalAttempts} attempts reported usage`,
    inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0,
    missingFieldCounts, byModel: {}, attempts: [], pricedAttempts: 0, unpricedAttempts: 0, unattributedAttempts: 0,
    costStatus: 'none', totalCostUsd: null, knownCostUsd: null,
    costProvenance: registry ? `Pricing registry ${registry.registryVersion}${summaryAsOf(registry) ? ` (as of ${summaryAsOf(registry)})` : ''}. Estimated LLM cost (USD), not a billing amount.` : 'No pricing registry loaded; estimated cost unavailable.',
    dataQuality: [],
  };
  const durationByAttempt = new Map<string, number>();
  for (const event of events) if (event.type === 'invocation.ended' && typeof event.durationMs === 'number' && Number.isFinite(event.durationMs)) durationByAttempt.set(event.attemptId, event.durationMs);
  let knownUnits = 0n;
  let pricedCount = 0;
  let inconsistentAttempts = 0;
  let derivedTotalAttempts = 0;
  const modelUnits = new Map<string, bigint>();
  for (const attempt of attempts) {
    const usage = attempt.usage;
    const { issues, missing, totalDerived } = validateAttempt(usage);
    if (issues.length) inconsistentAttempts++;
    if (totalDerived) derivedTotalAttempts++;
    for (const field of missing) missingFieldCounts[field] = (missingFieldCounts[field] ?? 0) + 1;
    const input = validTokenCount(usage.inputTokens) ? usage.inputTokens : 0;
    const output = validTokenCount(usage.outputTokens) ? usage.outputTokens : 0;
    const costInvalid = issues.some(issue => /exceed|valid non-negative integer token count/i.test(issue));
    const reasoning = costInvalid || issues.includes('Reasoning tokens exceed output tokens.') ? 0 : (validTokenCount(usage.reasoningTokens) ? usage.reasoningTokens : 0);
    const cachedRead = costInvalid || issues.includes('Cached read tokens exceed input tokens.') || issues.includes('Cache read and write tokens together exceed input tokens.') ? 0 : (validTokenCount(usage.cachedReadTokens) ? usage.cachedReadTokens : 0);
    const cacheWrite = costInvalid || issues.includes('Cache write tokens exceed input tokens.') || issues.includes('Cache read and write tokens together exceed input tokens.') ? 0 : (validTokenCount(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0);
    const providedTotal = validTokenCount(usage.totalTokens) ? usage.totalTokens : null;
    const derivedTotal = providedTotal === null && validTokenCount(usage.inputTokens) && validTokenCount(usage.outputTokens) ? (usage.inputTokens as number) + (usage.outputTokens as number) : null;
    const total = providedTotal ?? derivedTotal ?? 0;
    summary.inputTokens += input;
    summary.outputTokens += output;
    summary.reasoningTokens += reasoning;
    summary.cachedReadTokens += cachedRead;
    summary.cacheWriteTokens += cacheWrite;
    summary.totalTokens += total;
    const tier = usage.pricingTier || 'standard';
    const modality = usage.modality || 'text';
    let entry: PricingEntry | undefined;
    let rule: PricingProviderRule | undefined;
    if (registry) {
      entry = findPricing(registry, usage.provider, usage.model, tier, modality);
      if (!entry) rule = registry.providerRules?.find(item => item.provider === usage.provider && item.billing === 'no_provider_token_charge');
    }
    const inconsistent = issues.some(issue => /exceed|valid non-negative integer token count/i.test(issue));
    const estimate = inconsistent
      ? { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable' as const, reason: 'Token subset fields are inconsistent; cost not calculated.' }
      : estimateAttemptCost({ ...usage, pricingTier: tier, modality }, entry, rule);
    let costStatus: UsageAttemptView['costStatus'];
    if (estimate.costUnits !== null && estimate.provenance === 'local_no_token_charge') costStatus = 'zero_local';
    else if (estimate.costUnits !== null) costStatus = 'priced';
    else costStatus = 'unavailable';
    if (estimate.costUnits !== null) {
      pricedCount++;
      knownUnits += estimate.costUnits;
      const key = `${usage.provider}/${usage.model}`;
      modelUnits.set(key, (modelUnits.get(key) ?? 0n) + estimate.costUnits);
    } else {
      summary.unpricedAttempts++;
    }
    const view: UsageAttemptView = {
      invocationId: attempt.invocationId, attemptId: attempt.attemptId, revision: attempt.revision,
      provider: usage.provider, model: usage.model, requestedModel: usage.requestedModel,
      requestId: usage.requestId, pricingTier: tier, modality,
      inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, reasoningTokens: usage.reasoningTokens,
      cachedReadTokens: usage.cachedReadTokens, cacheWriteTokens: usage.cacheWriteTokens, totalTokens: usage.totalTokens,
      totalDerived, missingFields: missing, qualityIssues: issues, source: usage.source, completeness: usage.completeness,
      durationMs: usage.durationMs ?? durationByAttempt.get(attempt.attemptId),
      costUsd: estimate.usd, costUnits: estimate.costUnits === null ? null : estimate.costUnits.toString(),
      costStatus, costReason: estimate.reason, uncachedAssumption: estimate.uncachedAssumption,
      billingBuckets: Array.isArray(usage.billingBuckets) ? usage.billingBuckets : undefined,
      pricing: entry ? { registryVersion: entry.registryVersion || registry?.registryVersion || '', asOf: entry.asOf, sourceUrl: entry.sourceUrl, tier, modality, currency: entry.currency || 'USD', fixture: Boolean(entry.fixture) } : undefined,
    };
    summary.attempts.push(view);
    const modelKey = `${usage.provider}/${usage.model}`;
    if (!summary.byModel[modelKey]) {
      summary.byModel[modelKey] = {
        provider: usage.provider, model: usage.model, attempts: 0, pricedAttempts: 0, unpricedAttempts: 0,
        inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0,
        missingInputAttempts: 0, missingOutputAttempts: 0, missingReasoningAttempts: 0,
        knownCostUsd: null, costStatus: 'unavailable',
      };
    }
    const model = summary.byModel[modelKey];
    model.attempts++;
    if (estimate.costUnits !== null) model.pricedAttempts++; else model.unpricedAttempts++;
    model.inputTokens += input; model.outputTokens += output; model.reasoningTokens += reasoning;
    model.cachedReadTokens += cachedRead; model.cacheWriteTokens += cacheWrite; model.totalTokens += total;
    if (usage.inputTokens === null) model.missingInputAttempts++;
    if (usage.outputTokens === null) model.missingOutputAttempts++;
    if (usage.reasoningTokens === null) model.missingReasoningAttempts++;
  }
  summary.pricedAttempts = pricedCount;
  for (const [key, model] of Object.entries(summary.byModel)) {
    const units = modelUnits.get(key);
    model.knownCostUsd = units === undefined ? null : costUnitsToUsd(units);
    model.costStatus = model.unpricedAttempts === 0 && model.attempts > 0 ? 'complete' : model.pricedAttempts > 0 ? 'partial' : 'unavailable';
  }
  const unattributed = attempts.length < totalAttempts ? totalAttempts - attempts.length : 0;
  summary.unattributedAttempts = unattributed;
  if (attemptsWithUsage === 0) {
    summary.costStatus = 'none';
    summary.knownCostUsd = null;
    summary.totalCostUsd = null;
  } else if (summary.unpricedAttempts === 0 && unattributed === 0) {
    summary.costStatus = 'complete';
    summary.knownCostUsd = costUnitsToUsd(knownUnits);
    summary.totalCostUsd = summary.knownCostUsd;
  } else if (pricedCount > 0) {
    summary.costStatus = 'partial';
    summary.knownCostUsd = costUnitsToUsd(knownUnits);
    summary.totalCostUsd = null;
  } else {
    summary.costStatus = 'unavailable';
    summary.knownCostUsd = null;
    summary.totalCostUsd = null;
  }
  if (inconsistentAttempts > 0) summary.dataQuality.push(`${inconsistentAttempts} attempt${inconsistentAttempts === 1 ? '' : 's'} had inconsistent token subset counts; affected subsets were excluded from totals and cost.`);
  if (derivedTotalAttempts > 0) summary.dataQuality.push(`${derivedTotalAttempts} attempt${derivedTotalAttempts === 1 ? '' : 's'} had no provider total; input + output was used as a derived total.`);
  if (unattributed > 0) summary.dataQuality.push(`${unattributed} model attempt${unattributed === 1 ? '' : 's'} reported no usage. Missing values are shown as Not reported, not zero.`);
  if (summary.unpricedAttempts > 0 && attemptsWithUsage > 0) summary.dataQuality.push(`${summary.unpricedAttempts} reporting attempt${summary.unpricedAttempts === 1 ? '' : 's'} could not be priced with this registry.`);
  return summary;
}

function summaryAsOf(registry: PricingRegistry): string | null {
  if (registry.asOf) return registry.asOf;
  const dates = registry.entries.map(entry => entry.asOf).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : null;
}
