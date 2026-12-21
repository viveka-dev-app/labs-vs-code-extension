import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TraceEvent, Usage } from '../../trace/types';
import { collectUsage, summarizeUsage } from '../../usage/usage';
import { estimateAttemptCost, findPricing, PricingRegistry } from '../../cost/pricing';

const base = (eventId: string, producerSequence: number) => ({ schemaVersion: 1 as const, eventId, runId: 'run', producerId: 'test', producerSequence, timestampMs: producerSequence });
const start = (id: string, sequence: number, attemptNumber = 1, invocationId = id): TraceEvent => ({
  ...base(id, sequence), type: 'invocation.started', invocationId, attemptId: `${id}-attempt`, sourceId: 'agent', targetId: 'llm',
  channelId: 'agent->llm', operation: 'chat', attemptNumber,
});
const usageEvent = (id: string, sequence: number, attemptId: string, usage: Usage, revision = 1, invocationId = attemptId.replace('-attempt', '')): TraceEvent => ({
  ...base(`usage-${id}-${sequence}`, sequence), type: 'usage.updated', invocationId, attemptId, usage, revision,
});
const usage = (overrides: Partial<Usage> = {}): Usage => ({
  provider: 'openrouter', model: 'model-a', inputTokens: 1200, outputTokens: 300, reasoningTokens: 180,
  cachedReadTokens: 200, cacheWriteTokens: 0, totalTokens: 1500, source: 'provider_reported', completeness: 'final', ...overrides,
});

const fixtureRegistry: PricingRegistry = {
  registryVersion: 'test-fixture-1', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/pricing',
  entries: [
    { provider: 'openrouter', modelId: 'model-a', tier: 'standard', modality: 'text', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/a', registryVersion: 'test-fixture-1', fixture: true, usdPerMillion: { input: 2, output: 10, cachedRead: 0.2, cacheWrite: 0 } },
    { provider: 'openrouter', modelId: 'model-b', tier: 'standard', modality: 'text', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/b', registryVersion: 'test-fixture-1', fixture: true, usdPerMillion: { input: 1, output: 2 } },
  ],
};

test('AT-15 pricing fixture totals tokens and cost without reasoning or cache double counting', () => {
  const events: TraceEvent[] = [start('a1', 1), usageEvent('a1', 2, 'a1-attempt', usage())];
  const summary = summarizeUsage(events, fixtureRegistry);
  assert.equal(summary.attemptsWithUsage, 1);
  assert.equal(summary.totalAttempts, 1);
  assert.equal(summary.totalTokens, 1500);
  assert.equal(summary.inputTokens, 1200);
  assert.equal(summary.outputTokens, 300);
  assert.equal(summary.reasoningTokens, 180);
  assert.equal(summary.cachedReadTokens, 200);
  assert.equal(summary.costStatus, 'complete');
  assert.ok(Math.abs((summary.totalCostUsd ?? 0) - 0.00504) < 1e-12, String(summary.totalCostUsd));
  assert.equal(summary.attempts[0].costStatus, 'priced');
  assert.equal(summary.attempts[0].pricing?.fixture, true);
  assert.equal(findPricing(fixtureRegistry, 'openrouter', 'model-a', 'standard', 'text')?.fixture, true);
  assert.equal(findPricing(fixtureRegistry, 'openrouter', 'model-a', 'batch', 'text'), undefined);
  assert.equal(findPricing(fixtureRegistry, 'other-provider', 'model-a', 'standard', 'text'), undefined);
});

test('AT-16 two models and a failed billable attempt are priced per attempt and aggregated', () => {
  const events: TraceEvent[] = [
    start('a1', 1), usageEvent('a1', 2, 'a1-attempt', usage()),
    start('b1', 3), usageEvent('b1', 4, 'b1-attempt', usage({ model: 'model-b', inputTokens: 1000, outputTokens: 500, reasoningTokens: null, cachedReadTokens: null, cacheWriteTokens: null, totalTokens: 1500 })),
    { ...base('b1-end', 5), type: 'invocation.ended', invocationId: 'b1', attemptId: 'b1-attempt', status: 'failed', error: { category: 'provider', message: 'HTTP 500', origin: 'provider' } },
    start('c1', 6), // no usage reported
  ];
  const summary = summarizeUsage(events, fixtureRegistry);
  assert.equal(summary.totalAttempts, 3);
  assert.equal(summary.attemptsWithUsage, 2);
  assert.equal(summary.coverage, '2/3 attempts reported usage');
  assert.equal(summary.logicalCalls, 3);
  // 0.00504 + (1000*1 + 500*2)/1e6 = 0.00504 + 0.002 = 0.00704
  assert.equal(summary.costStatus, 'partial');
  assert.equal(summary.totalCostUsd, null);
  assert.ok(Math.abs((summary.knownCostUsd ?? 0) - 0.00704) < 1e-12, String(summary.knownCostUsd));
  assert.equal(summary.unpricedAttempts, 0); // the attempt with no usage event is unattributed, not a reporting attempt
  assert.equal(summary.unattributedAttempts, 1);
  const failed = summary.attempts.find(a => a.attemptId === 'b1-attempt');
  assert.ok(failed);
  assert.equal(failed.costStatus, 'priced');
  const models = Object.values(summary.byModel);
  assert.equal(models.length, 2);
  assert.ok(models.every(m => m.costStatus === 'complete'));
});

test('AT-13 duplicate and late cumulative usage revisions are not summed twice', () => {
  const revision1 = usage({ outputTokens: 100, totalTokens: 1300, completeness: 'partial' });
  const revision2 = usage({ outputTokens: 500, totalTokens: 1700, completeness: 'final' });
  const events: TraceEvent[] = [
    start('a1', 1), usageEvent('a1', 2, 'a1-attempt', revision1, 1), usageEvent('a1', 3, 'a1-attempt', revision2, 2),
    usageEvent('a1', 4, 'a1-attempt', revision2, 2), // duplicate final
    usageEvent('a1', 5, 'a1-attempt', revision1, 1), // late older revision
  ];
  const collected = collectUsage(events);
  assert.equal(collected.length, 1);
  assert.equal(collected[0].revision, 2);
  const summary = summarizeUsage(events, fixtureRegistry);
  assert.equal(summary.attemptsWithUsage, 1);
  assert.equal(summary.outputTokens, 500);
  assert.equal(summary.totalTokens, 1700);
  assert.ok(Math.abs((summary.totalCostUsd ?? 0) - ((1200 - 200) * 2 + 200 * 0.2 + 500 * 10) / 1_000_000) < 1e-12);
});

test('AT-14 missing fields, unknown models and inconsistent subsets stay unavailable without fabricated values', () => {
  const missing: TraceEvent[] = [start('a1', 1), usageEvent('a1', 2, 'a1-attempt', usage({ reasoningTokens: null, cachedReadTokens: null, cacheWriteTokens: null, totalTokens: null, inputTokens: 1000, outputTokens: 200 }))];
  const missingSummary = summarizeUsage(missing, fixtureRegistry);
  assert.equal(missingSummary.missingFieldCounts.reasoningTokens, 1);
  assert.equal(missingSummary.missingFieldCounts.cachedReadTokens, 1);
  assert.equal(missingSummary.attempts[0].totalDerived, true);
  assert.equal(missingSummary.attempts[0].reasoningTokens, null);
  assert.equal(missingSummary.attempts[0].costStatus, 'priced');
  assert.equal(missingSummary.attempts[0].uncachedAssumption, true);
  assert.match(missingSummary.attempts[0].qualityIssues.join(' '), /^$/);

  const unknown: TraceEvent[] = [start('u1', 1), usageEvent('u1', 2, 'u1-attempt', usage({ model: 'unknown-model' }))];
  const unknownSummary = summarizeUsage(unknown, fixtureRegistry);
  assert.equal(unknownSummary.costStatus, 'unavailable');
  assert.equal(unknownSummary.totalCostUsd, null);
  assert.equal(unknownSummary.knownCostUsd, null);
  assert.equal(unknownSummary.attempts[0].costUsd, null);
  assert.equal(unknownSummary.attempts[0].costStatus, 'unavailable');

  const inconsistent: TraceEvent[] = [start('i1', 1), usageEvent('i1', 2, 'i1-attempt', usage({ inputTokens: 1000, outputTokens: 100, reasoningTokens: 200, cachedReadTokens: 500, cacheWriteTokens: 600 }))];
  const bad = summarizeUsage(inconsistent, fixtureRegistry);
  assert.ok(bad.attempts[0].qualityIssues.some(issue => issue.includes('Reasoning tokens exceed')));
  assert.ok(bad.attempts[0].qualityIssues.some(issue => issue.includes('together exceed')));
  assert.equal(bad.attempts[0].costStatus, 'unavailable');
  assert.equal(bad.reasoningTokens, 0);
  assert.equal(bad.cachedReadTokens, 0);
  assert.equal(bad.cacheWriteTokens, 0);
  assert.ok(bad.dataQuality.length > 0);

  const noUsage: TraceEvent[] = [start('n1', 1)];
  const none = summarizeUsage(noUsage, fixtureRegistry);
  assert.equal(none.attemptsWithUsage, 0);
  assert.equal(none.totalAttempts, 1);
  assert.equal(none.coverage, '0/1 attempts reported usage');
  assert.equal(none.costStatus, 'none');
  assert.equal(none.totalCostUsd, null);
});

test('local Ollama usage uses the explicit zero-token-charge provider rule and unknown providers stay unavailable', () => {
  const registry: PricingRegistry = { ...fixtureRegistry, providerRules: [{ provider: 'ollama', billing: 'no_provider_token_charge', note: 'local model', sourceUrl: 'https://example.test/local', asOf: '2026-01-01' }] };
  const local: TraceEvent[] = [start('l1', 1), usageEvent('l1', 2, 'l1-attempt', usage({ provider: 'ollama', model: 'llama-local' }))];
  const localSummary = summarizeUsage(local, registry);
  assert.equal(localSummary.costStatus, 'complete');
  assert.equal(localSummary.totalCostUsd, 0);
  assert.equal(localSummary.attempts[0].costStatus, 'zero_local');
  const other = summarizeUsage([start('x1', 1), usageEvent('x1', 2, 'x1-attempt', usage({ provider: 'other', model: 'model-a' }))], registry);
  assert.equal(other.costStatus, 'unavailable');
  assert.equal(other.totalCostUsd, null);
});

test('bundled pricing registry entries carry version, date, currency and official source URLs', () => {
  const registry = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'resources', 'pricing', 'registry.json'), 'utf8')) as PricingRegistry;
  assert.ok(registry.registryVersion.length > 0);
  assert.equal(registry.currency, 'USD');
  assert.ok(registry.entries.length >= 5);
  for (const entry of registry.entries) {
    assert.equal(entry.currency, 'USD');
    assert.match(entry.asOf, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(entry.sourceUrl, /^https:\/\//);
    assert.doesNotMatch(entry.sourceUrl, /example\.com/);
    assert.notEqual(entry.fixture, true);
    assert.equal(entry.registryVersion, registry.registryVersion);
    assert.ok(Number.isFinite(entry.usdPerMillion.input) && entry.usdPerMillion.input >= 0);
    assert.ok(Number.isFinite(entry.usdPerMillion.output) && entry.usdPerMillion.output >= 0);
  }
  for (const rule of registry.providerRules ?? []) {
    assert.equal(rule.billing, 'no_provider_token_charge');
    assert.match(rule.sourceUrl, /^https:\/\//);
  }
});

test('pricing estimator rejects missing counts and invalid subset arithmetic', () => {
  const entry = fixtureRegistry.entries[0];
  assert.equal(estimateAttemptCost({ inputTokens: null, outputTokens: 10, cachedReadTokens: null, cacheWriteTokens: null }, entry).usd, null);
  assert.equal(estimateAttemptCost({ inputTokens: 10, outputTokens: 10, cachedReadTokens: 20, cacheWriteTokens: null }, entry).usd, null);
  assert.ok(Math.abs((estimateAttemptCost({ inputTokens: 1200, outputTokens: 300, cachedReadTokens: 200, cacheWriteTokens: 0 }, entry).usd ?? 0) - 0.00504) < 1e-12);
});
