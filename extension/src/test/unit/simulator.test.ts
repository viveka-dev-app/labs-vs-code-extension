import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Script } from 'node:vm';
import { join } from 'node:path';
import { capstoneSimulatorEnabled, loadBundledCourse } from '../../content/catalogue';
import { PricingRegistry } from '../../cost/pricing';
import {
  buildCapstoneReport, compareScenarios, computeScenario, defaultScenario, observedScenarioRows, simulatorCostPerAttempt,
  simulatorFiniteNonNegative, simulatorPricingLookup, validateScenario, SimulatorScenario,
} from '../../cost/simulator';
import { summarizeUsage } from '../../usage/usage';
import type { TraceEvent, Usage } from '../../trace/types';

const fixtureRegistry: PricingRegistry = {
  registryVersion: 'test-fixture-1', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/pricing',
  entries: [
    { provider: 'fixture', modelId: 'model', tier: 'standard', modality: 'text', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/model', registryVersion: 'test-fixture-1', fixture: true, usdPerMillion: { input: 2, output: 10, cachedRead: 0.2 } },
    { provider: 'fixture', modelId: 'small', tier: 'standard', modality: 'text', currency: 'USD', asOf: '2026-01-01', sourceUrl: 'https://example.test/small', registryVersion: 'test-fixture-1', fixture: true, usdPerMillion: { input: 0.5, output: 2 } },
  ],
};

function scenario(overrides: Partial<SimulatorScenario> = {}): SimulatorScenario {
  return {
    id: 'baseline', label: 'Baseline',
    workload: { dailyActiveUsers: 1000, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 },
    rows: [{
      id: 'row-1', role: 'Primary', provider: 'fixture', modelId: 'model', tier: 'standard', modality: 'text',
      logicalCallsPerRequest: 6, extraAttemptsPerLogicalCall: 0,
      avgInputTokensPerAttempt: 4000, avgOutputTokensPerAttempt: 1000,
      cachedReadSharePct: 0, cacheWriteSharePct: 0,
    }],
    ...overrides,
  };
}

test('AT-17 simulator capability depends on explicit capstone capability, not lesson title or usage', () => {
  const course = loadBundledCourse(join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai'));
  const capstone = course.lessons.find(lesson => lesson.id === 'l15-capstone');
  assert.ok(capstone);
  assert.equal(capstoneSimulatorEnabled(capstone), true);
  const normal = course.lessons.slice(0, 7);
  assert.ok(normal.every(lesson => !capstoneSimulatorEnabled(lesson)));
  // Same execution/usage flags on a normal lesson must not enable the simulator.
  assert.equal(capstoneSimulatorEnabled({ kind: 'lesson', execution: { enabled: true, usageEnabled: true, simulatorEnabled: true } }), false);
  assert.equal(capstoneSimulatorEnabled({ kind: 'capstone', execution: { enabled: true, usageEnabled: true } }), false);
  assert.equal(capstoneSimulatorEnabled({ kind: 'capstone', execution: { enabled: false, simulatorEnabled: true } }), false);
  // A titled capstone without the capability flag is still disabled.
  assert.equal(capstoneSimulatorEnabled({ kind: 'capstone', execution: { enabled: true, simulatorEnabled: false } }), false);
  assert.equal(capstoneSimulatorEnabled({ kind: 'lesson', execution: { enabled: true, simulatorEnabled: true } }), false);
});

test('AT-18 worked synthetic simulator fixture gives 900k attempts and exact projected costs', () => {
  const result = computeScenario(scenario(), fixtureRegistry);
  assert.equal(result.valid, true);
  assert.equal(result.monthlyRequests, 150000);
  assert.equal(result.monthlyAttempts, 900000);
  assert.ok(Math.abs((result.rows[0].costPerAttemptUsd ?? 0) - 0.018) < 1e-12);
  assert.ok(Math.abs((result.llmMonthlyUsd ?? 0) - 16200) < 1e-9);
  assert.ok(Math.abs((result.llmDailyUsd ?? 0) - 540) < 1e-9);
  assert.ok(Math.abs((result.llmAnnualUsd ?? 0) - 194400) < 1e-9);
  assert.ok(Math.abs((result.llmPerRequestUsd ?? 0) - 0.108) < 1e-12);
  assert.ok(Math.abs((result.estimatedTotalMonthlyUsd ?? 0) - 16200) < 1e-9);
  assert.equal(result.costStatus, 'complete');
});

test('AT-19 caching, retries, model routing, missing rates, zero volume and invalid inputs recalculate safely', () => {
  const cached = computeScenario(scenario({ rows: [{ ...scenario().rows[0], cachedReadSharePct: 50 }] }), fixtureRegistry);
  // (2000*2 + 2000*0.2 + 1000*10)/1e6 = 0.0144 per attempt, monthly 12960
  assert.ok(Math.abs((cached.rows[0].costPerAttemptUsd ?? 0) - 0.0144) < 1e-12);
  assert.ok(Math.abs((cached.llmMonthlyUsd ?? 0) - 12960) < 1e-9);
  assert.ok((cached.llmMonthlyUsd ?? Infinity) < 16200);

  const retried = computeScenario(scenario({ rows: [{ ...scenario().rows[0], extraAttemptsPerLogicalCall: 1 }] }), fixtureRegistry);
  assert.equal(retried.rows[0].attemptsPerRequest, 12);
  assert.equal(retried.monthlyAttempts, 1800000);
  assert.ok(Math.abs((retried.llmMonthlyUsd ?? 0) - 32400) < 1e-9);

  const routed = computeScenario(scenario({ rows: [{ ...scenario().rows[0], modelId: 'small', avgInputTokensPerAttempt: 2000, avgOutputTokensPerAttempt: 500 }] }), fixtureRegistry);
  // (2000*0.5 + 500*2)/1e6 = 0.002 per attempt, monthly 150000*6*0.002 = 1800
  assert.ok(Math.abs((routed.llmMonthlyUsd ?? 0) - 1800) < 1e-9);

  const unknown = computeScenario(scenario({ rows: [{ ...scenario().rows[0], modelId: 'missing-model' }] }), fixtureRegistry);
  assert.equal(unknown.costStatus, 'unavailable');
  assert.equal(unknown.llmMonthlyUsd, null);
  assert.equal(unknown.estimatedTotalMonthlyUsd, null);
  assert.equal(unknown.rows[0].monthlyCostUsd, null);
  assert.ok(JSON.stringify(unknown).indexOf('NaN') < 0 && JSON.stringify(unknown).indexOf('Infinity') < 0);

  const mixed = computeScenario(scenario({ rows: [scenario().rows[0], { ...scenario().rows[0], id: 'row-2', role: 'Extra', modelId: 'missing-model' }] }), fixtureRegistry);
  assert.equal(mixed.costStatus, 'partial');
  assert.equal(mixed.llmMonthlyUsd, null);
  assert.ok(Math.abs((mixed.knownLlmMonthlyUsd ?? 0) - 16200) < 1e-9);
  assert.equal(mixed.estimatedTotalMonthlyUsd, null);

  const zero = computeScenario(scenario({ workload: { dailyActiveUsers: 0, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 }, rows: [{ ...scenario().rows[0], modelId: 'small' }] }), fixtureRegistry);
  assert.equal(zero.monthlyRequests, 0);
  assert.equal(zero.llmMonthlyUsd, 0);
  assert.equal(zero.estimatedTotalMonthlyUsd, 0);
  const optimizedPositive = computeScenario(scenario({ id: 'optimized', label: 'Optimized' }), fixtureRegistry);
  const comparison = compareScenarios(zero, optimizedPositive, scenario({ workload: { dailyActiveUsers: 0, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 } }), scenario({ id: 'optimized', label: 'Optimized' }));
  assert.equal(comparison.savingsPercent, null);
  assert.ok(comparison.savingsMonthlyUsd !== null && Number.isFinite(comparison.savingsMonthlyUsd));
  assert.ok(comparison.notes.some(note => note.includes('zero')));

  const differentWorkload = compareScenarios(computeScenario(scenario(), fixtureRegistry), optimizedPositive, scenario(), scenario({ id: 'optimized', label: 'Optimized', workload: { dailyActiveUsers: 2000, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 } }));
  assert.equal(differentWorkload.comparableWorkload, false);
  assert.ok(differentWorkload.notes.some(note => note.includes('different workload')));

  const invalidWorkload = scenario({ workload: { dailyActiveUsers: Number.NaN, requestsPerUserPerDay: -1, daysPerMonth: 0, otherMonthlyCostUsd: Number.POSITIVE_INFINITY } });
  assert.ok(validateScenario(invalidWorkload).length >= 3);
  const invalidResult = computeScenario(invalidWorkload, fixtureRegistry);
  assert.equal(invalidResult.valid, false);
  assert.equal(invalidResult.estimatedTotalMonthlyUsd, null);
  const invalidShares = computeScenario(scenario({ rows: [{ ...scenario().rows[0], cachedReadSharePct: 70, cacheWriteSharePct: 50 }] }), fixtureRegistry);
  assert.equal(invalidShares.valid, false);
  assert.ok(invalidShares.errors.some(error => error.field === 'cacheShare'));
  const huge = computeScenario(scenario({ workload: { dailyActiveUsers: 1_000_000_000, requestsPerUserPerDay: 1_000_000, daysPerMonth: 30, otherMonthlyCostUsd: 0 } }), fixtureRegistry);
  assert.equal(huge.valid, false);
  assert.ok(huge.errors.some(error => error.field === 'workload'));
});

test('AT-20 capstone report includes context, assumptions, rates, outputs, exclusions and redacted notes', () => {
  const baseline = scenario();
  const optimized = scenario({ id: 'optimized', label: 'Optimized', rows: [{ ...scenario().rows[0], logicalCallsPerRequest: 5, avgInputTokensPerAttempt: 2500, avgOutputTokensPerAttempt: 800 }] });
  const report = buildCapstoneReport({
    projectId: 'project-123', runId: 'run-456', baseline, optimized,
    hypothesis: 'Route routine calls to a smaller model; api_key=sk-abcdefghijklmnopqrstuv',
    evaluationNotes: 'Evaluated on synthetic cases; no quality drop claimed.',
    observedCoverage: '2/2 attempts reported usage',
  }, fixtureRegistry);
  for (const needle of [
    'project-123', 'run-456', '2/2 attempts reported usage', 'test-fixture-1', '2026-01-01', 'https://example.test/model',
    '16200', 'Baseline', 'Optimized', 'Excluded costs', 'infrastructure', 'Optimization hypothesis', 'Evaluated on synthetic cases',
    'No automatic grading', 'Excludes infrastructure', 'savings',
  ]) assert.ok(report.includes(needle), `report missing ${needle}`);
  assert.ok(!report.includes('sk-abcdefghijklmnopqrstuv'), 'secret leaked into report');
  assert.ok(!report.includes('NaN') && !report.includes('Infinity'));
  const failedReport = buildCapstoneReport({ projectId: 'p', runId: 'r', baseline: scenario(), optimized: scenario({ id: 'optimized', label: 'Optimized', rows: [{ ...scenario().rows[0], modelId: 'missing' }] }), hypothesis: '', evaluationNotes: '' }, fixtureRegistry);
  assert.ok(failedReport.includes('unavailable'));
  assert.ok(!failedReport.includes('NaN') && !failedReport.includes('Infinity'));
});

test('observed scenario rows copy run usage without a second retry multiplier and need an explicit request count', () => {
  const base = (eventId: string, producerSequence: number) => ({ schemaVersion: 1 as const, eventId, runId: 'run', producerId: 'test', producerSequence, timestampMs: producerSequence });
  const usage: Usage = { provider: 'openrouter', model: 'model-a', inputTokens: 1200, outputTokens: 300, reasoningTokens: 180, cachedReadTokens: 200, cacheWriteTokens: 0, totalTokens: 1500, source: 'provider_reported', completeness: 'final' };
  const events: TraceEvent[] = [
    { ...base('s1', 1), type: 'invocation.started', invocationId: 'a1', attemptId: 'a1-attempt', sourceId: 'agent', targetId: 'llm', channelId: 'agent->llm', operation: 'chat', attemptNumber: 1 },
    { ...base('u1', 2), type: 'usage.updated', invocationId: 'a1', attemptId: 'a1-attempt', usage, revision: 1 },
    { ...base('s2', 3), type: 'invocation.started', invocationId: 'a2', attemptId: 'a2-attempt', sourceId: 'agent', targetId: 'llm', channelId: 'agent->llm', operation: 'chat', attemptNumber: 1 },
    { ...base('u2', 4), type: 'usage.updated', invocationId: 'a2', attemptId: 'a2-attempt', usage: { ...usage, inputTokens: 800, outputTokens: 200, cachedReadTokens: 0, totalTokens: 1000 }, revision: 1 },
  ];
  const summary = summarizeUsage(events, fixtureRegistry);
  const copied = observedScenarioRows(summary, fixtureRegistry, 1);
  assert.equal(copied.rows.length, 1);
  assert.equal(copied.rows[0].provider, 'openrouter');
  assert.equal(copied.rows[0].modelId, 'model-a');
  assert.equal(copied.rows[0].logicalCallsPerRequest, 2);
  assert.equal(copied.rows[0].extraAttemptsPerLogicalCall, 0);
  assert.equal(copied.rows[0].avgInputTokensPerAttempt, 1000);
  assert.equal(copied.rows[0].avgOutputTokensPerAttempt, 250);
  assert.equal(copied.rows[0].cachedReadSharePct, 10); // 200 cached of 2000 total input
  assert.match(copied.note, /editable production assumptions/);
  const missingCount = observedScenarioRows(summary, fixtureRegistry, 0);
  assert.equal(missingCount.rows.length, 0);
  assert.match(missingCount.note, /observed request count/);
  assert.equal(observedScenarioRows(null, fixtureRegistry, 1).rows.length, 0);
});

test('default scenario uses a non-fixture registry entry when available and simulator functions embed in the Lab Guide', () => {
  const defaults = defaultScenario('baseline', { ...fixtureRegistry, entries: [{ ...fixtureRegistry.entries[0], fixture: false }, ...fixtureRegistry.entries.slice(1)] });
  assert.equal(defaults.rows[0].modelId, 'model');
  assert.equal(defaults.rows[0].provider, 'fixture');
  const script = [
    simulatorFiniteNonNegative, simulatorPricingLookup, simulatorCostPerAttempt, validateScenario, computeScenario,
    compareScenarios, observedScenarioRows, defaultScenario,
  ].map(fn => fn.toString()).join('\n');
  const context: Record<string, unknown> = {};
  new Script(`${script}\nthis.computeScenario = computeScenario; this.defaultScenario = defaultScenario;`).runInNewContext(context);
  const compute = context.computeScenario as typeof computeScenario;
  const result = compute(scenario(), fixtureRegistry);
  assert.ok(Math.abs((result.llmMonthlyUsd ?? 0) - 16200) < 1e-9);
});
