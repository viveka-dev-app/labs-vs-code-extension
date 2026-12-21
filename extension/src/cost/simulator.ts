import type { PricingRegistry, PricingEntry, PricingProviderRule } from './pricing';
import type { UsageSummary } from '../usage/usage';

export interface SimulatorWorkload {
  dailyActiveUsers: number;
  requestsPerUserPerDay: number;
  daysPerMonth: number;
  otherMonthlyCostUsd: number;
}
export interface SimulatorRow {
  id: string;
  role: string;
  provider: string;
  modelId: string;
  tier: string;
  modality: string;
  logicalCallsPerRequest: number;
  extraAttemptsPerLogicalCall: number;
  avgInputTokensPerAttempt: number;
  avgOutputTokensPerAttempt: number;
  cachedReadSharePct: number;
  cacheWriteSharePct: number;
}
export interface SimulatorScenario {
  id: 'baseline' | 'optimized';
  label: string;
  workload: SimulatorWorkload;
  rows: SimulatorRow[];
}
export interface SimulatorReportInput {
  projectId?: string;
  runId?: string;
  baseline: SimulatorScenario;
  optimized: SimulatorScenario;
  hypothesis: string;
  evaluationNotes: string;
  observedCoverage?: string;
}
export interface SimulatorValidationError { rowId?: string; field: string; message: string }
export interface SimulatorRowResult {
  rowId: string;
  role: string;
  provider: string;
  modelId: string;
  tier: string;
  modality: string;
  attemptsPerRequest: number;
  monthlyAttempts: number;
  costPerAttemptUsd: number | null;
  monthlyCostUsd: number | null;
  costStatus: 'priced' | 'zero_local' | 'unavailable';
  reason?: string;
  pricing?: { registryVersion: string; asOf: string; sourceUrl: string; currency: string; fixture: boolean; input: number; output: number; cachedRead?: number; cacheWrite?: number; notes?: string };
}
export interface SimulatorScenarioResult {
  id: 'baseline' | 'optimized';
  label: string;
  valid: boolean;
  errors: SimulatorValidationError[];
  monthlyRequests: number | null;
  monthlyAttempts: number | null;
  rows: SimulatorRowResult[];
  llmMonthlyUsd: number | null;
  knownLlmMonthlyUsd: number | null;
  llmDailyUsd: number | null;
  llmAnnualUsd: number | null;
  llmPerRequestUsd: number | null;
  otherMonthlyCostUsd: number;
  estimatedTotalMonthlyUsd: number | null;
  costStatus: 'complete' | 'partial' | 'unavailable';
  tokenTotals: { inputTokens: number | null; outputTokens: number | null } | null;
}
export interface SimulatorComparison {
  baseline: SimulatorScenarioResult;
  optimized: SimulatorScenarioResult;
  savingsMonthlyUsd: number | null;
  savingsPercent: number | null;
  comparableWorkload: boolean;
  workloadNote: string;
  pricingNote: string;
  notes: string[];
}

export function simulatorFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function simulatorPricingLookup(registry: PricingRegistry | null | undefined, row: { provider: string; modelId: string; tier: string; modality: string }): { entry?: PricingEntry; rule?: PricingProviderRule } {
  if (!registry || !Array.isArray(registry.entries)) return {};
  const tier = row.tier || 'standard';
  const modality = row.modality || 'text';
  const entry = registry.entries.find(item =>
    item.provider === row.provider && item.modelId === row.modelId
    && (item.tier || 'standard') === tier && (item.modality || 'text') === modality
    && (item.currency || registry.currency) === 'USD'
    && simulatorFiniteNonNegative(item.usdPerMillion.input)
    && simulatorFiniteNonNegative(item.usdPerMillion.output));
  if (entry) return { entry };
  const rule = registry.providerRules?.find(item => item.provider === row.provider && item.billing === 'no_provider_token_charge');
  return { rule };
}

export function simulatorCostPerAttempt(inputTokens: number, outputTokens: number, cachedReadSharePct: number, cacheWriteSharePct: number, registry: PricingRegistry | null | undefined, row: { provider: string; modelId: string; tier: string; modality: string }): { usd: number | null; status: 'priced' | 'zero_local' | 'unavailable'; reason?: string; pricing?: SimulatorRowResult['pricing'] } {
  const { entry, rule } = simulatorPricingLookup(registry, row);
  if (!entry && rule && rule.billing === 'no_provider_token_charge') {
    return { usd: 0, status: 'zero_local', reason: rule.note };
  }
  if (!entry) return { usd: null, status: 'unavailable', reason: 'No matching verified rate entry for this model.' };
  if (!simulatorFiniteNonNegative(inputTokens) || !simulatorFiniteNonNegative(outputTokens)) return { usd: null, status: 'unavailable', reason: 'Token assumptions are not valid non-negative numbers.' };
  if (!simulatorFiniteNonNegative(cachedReadSharePct) || !simulatorFiniteNonNegative(cacheWriteSharePct) || cachedReadSharePct + cacheWriteSharePct > 100) return { usd: null, status: 'unavailable', reason: 'Cache shares must be between 0% and 100% and sum to at most 100%.' };
  const cachedReadTokens = inputTokens * cachedReadSharePct / 100;
  const cacheWriteTokens = inputTokens * cacheWriteSharePct / 100;
  const uncachedInputTokens = inputTokens - cachedReadTokens - cacheWriteTokens;
  if (cachedReadTokens > 0 && !simulatorFiniteNonNegative(entry.usdPerMillion.cachedRead)) return { usd: null, status: 'unavailable', reason: 'Cached read share is non-zero but the registry has no cached-read rate.' };
  if (cacheWriteTokens > 0 && !simulatorFiniteNonNegative(entry.usdPerMillion.cacheWrite)) return { usd: null, status: 'unavailable', reason: 'Cache write share is non-zero but the registry has no cache-write rate.' };
  const readRate = entry.usdPerMillion.cachedRead ?? entry.usdPerMillion.input;
  const writeRate = entry.usdPerMillion.cacheWrite ?? entry.usdPerMillion.input;
  const usd = (uncachedInputTokens * entry.usdPerMillion.input + cachedReadTokens * readRate + cacheWriteTokens * writeRate + outputTokens * entry.usdPerMillion.output) / 1_000_000;
  if (!Number.isFinite(usd) || usd < 0) return { usd: null, status: 'unavailable', reason: 'Cost calculation was not finite.' };
  return { usd, status: 'priced', pricing: { registryVersion: entry.registryVersion || registry?.registryVersion || '', asOf: entry.asOf, sourceUrl: entry.sourceUrl, currency: entry.currency || 'USD', fixture: Boolean(entry.fixture), input: entry.usdPerMillion.input, output: entry.usdPerMillion.output, ...(entry.usdPerMillion.cachedRead !== undefined ? { cachedRead: entry.usdPerMillion.cachedRead } : {}), ...(entry.usdPerMillion.cacheWrite !== undefined ? { cacheWrite: entry.usdPerMillion.cacheWrite } : {}), ...(entry.notes ? { notes: entry.notes } : {}) } };
}

export function validateScenario(scenario: SimulatorScenario): SimulatorValidationError[] {
  const errors: SimulatorValidationError[] = [];
  const w = scenario?.workload;
  if (!w || typeof w !== 'object') return [{ field: 'workload', message: 'Workload is missing.' }];
  const checkNumber = (field: string, label: string, value: unknown, max: number, integer = false, min = 0) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) { errors.push({ field, message: `${label} must be a finite number.` }); return; }
    if (value < min) { errors.push({ field, message: `${label} must be at least ${min}.` }); return; }
    if (value > max) { errors.push({ field, message: `${label} must be at most ${max}.` }); return; }
    if (integer && !Number.isInteger(value)) errors.push({ field, message: `${label} must be a whole number.` });
  };
  checkNumber('workload.dailyActiveUsers', 'Daily active users', w.dailyActiveUsers, 1_000_000_000, true);
  checkNumber('workload.requestsPerUserPerDay', 'Requests per user per day', w.requestsPerUserPerDay, 1_000_000);
  checkNumber('workload.daysPerMonth', 'Days per month', w.daysPerMonth, 31, true, 1);
  checkNumber('workload.otherMonthlyCostUsd', 'Other monthly costs', w.otherMonthlyCostUsd, 1_000_000_000);
  const monthlyRequests = (w.dailyActiveUsers ?? 0) * (w.requestsPerUserPerDay ?? 0) * (w.daysPerMonth ?? 0);
  if (!Number.isFinite(monthlyRequests) || monthlyRequests > 1e12) errors.push({ field: 'workload', message: 'Monthly request volume exceeds the safe calculation limit.' });
  if (!Array.isArray(scenario.rows) || scenario.rows.length === 0) {
    errors.push({ field: 'rows', message: 'Add at least one model row.' });
    return errors;
  }
  if (scenario.rows.length > 20) errors.push({ field: 'rows', message: 'At most 20 model rows are supported.' });
  const seen = new Set<string>();
  scenario.rows.forEach((row, index) => {
    const rowId = row?.id || `row-${index + 1}`;
    if (!row || typeof row !== 'object') { errors.push({ rowId, field: 'rows', message: 'Model row is missing.' }); return; }
    if (seen.has(rowId)) errors.push({ rowId, field: 'id', message: 'Model row IDs must be unique.' });
    seen.add(rowId);
    if (typeof row.role !== 'string' || !row.role.trim() || row.role.length > 80) errors.push({ rowId, field: 'role', message: 'Role label must be 1 to 80 characters.' });
    if (typeof row.provider !== 'string' || !row.provider) errors.push({ rowId, field: 'provider', message: 'Provider is required.' });
    if (typeof row.modelId !== 'string' || !row.modelId) errors.push({ rowId, field: 'modelId', message: 'Model is required.' });
    if (typeof row.tier !== 'string' || !row.tier) errors.push({ rowId, field: 'tier', message: 'Pricing tier is required.' });
    if (typeof row.modality !== 'string' || !row.modality) errors.push({ rowId, field: 'modality', message: 'Modality is required.' });
    checkNumber(`rows.${rowId}.logicalCallsPerRequest`, 'Logical calls per request', row.logicalCallsPerRequest, 10_000);
    checkNumber(`rows.${rowId}.extraAttemptsPerLogicalCall`, 'Extra attempts per logical call', row.extraAttemptsPerLogicalCall, 10_000);
    checkNumber(`rows.${rowId}.avgInputTokensPerAttempt`, 'Average input tokens per attempt', row.avgInputTokensPerAttempt, 1_000_000_000);
    checkNumber(`rows.${rowId}.avgOutputTokensPerAttempt`, 'Average output tokens per attempt', row.avgOutputTokensPerAttempt, 1_000_000_000);
    checkNumber(`rows.${rowId}.cachedReadSharePct`, 'Cached read share', row.cachedReadSharePct, 100);
    checkNumber(`rows.${rowId}.cacheWriteSharePct`, 'Cache write share', row.cacheWriteSharePct, 100);
    if (typeof row.cachedReadSharePct === 'number' && typeof row.cacheWriteSharePct === 'number' && Number.isFinite(row.cachedReadSharePct) && Number.isFinite(row.cacheWriteSharePct) && row.cachedReadSharePct + row.cacheWriteSharePct > 100) {
      errors.push({ rowId, field: 'cacheShare', message: 'Cached read and cache write shares must sum to at most 100%.' });
    }
  });
  return errors;
}

export function computeScenario(scenario: SimulatorScenario, registry: PricingRegistry | null | undefined): SimulatorScenarioResult {
  const errors = validateScenario(scenario);
  const w = scenario?.workload;
  const base: SimulatorScenarioResult = {
    id: scenario?.id === 'optimized' ? 'optimized' : 'baseline', label: scenario?.label || (scenario?.id === 'optimized' ? 'Optimized' : 'Baseline'),
    valid: errors.length === 0, errors, monthlyRequests: null, monthlyAttempts: null, rows: [],
    llmMonthlyUsd: null, knownLlmMonthlyUsd: null, llmDailyUsd: null, llmAnnualUsd: null, llmPerRequestUsd: null,
    otherMonthlyCostUsd: simulatorFiniteNonNegative(w?.otherMonthlyCostUsd) ? w.otherMonthlyCostUsd : 0,
    estimatedTotalMonthlyUsd: null, costStatus: 'unavailable', tokenTotals: null,
  };
  if (errors.length || !w) return base;
  const monthlyRequests = w.dailyActiveUsers * w.requestsPerUserPerDay * w.daysPerMonth;
  if (!Number.isFinite(monthlyRequests) || monthlyRequests > 1e12 || monthlyRequests < 0) {
    base.valid = false;
    base.errors.push({ field: 'workload', message: 'Monthly request volume is outside the safe calculation range.' });
    return base;
  }
  let monthlyAttempts = 0;
  let knownMonthly = 0;
  let monthlyPerRequest = 0;
  let pricedRows = 0;
  let unavailableNonZeroRows = 0;
  let inputTokensMonthly = 0;
  let outputTokensMonthly = 0;
  let inputTokensKnown = true;
  let outputTokensKnown = true;
  const rows: SimulatorRowResult[] = [];
  for (const row of scenario.rows) {
    const attemptsPerRequest = row.logicalCallsPerRequest * (1 + row.extraAttemptsPerLogicalCall);
    const rowMonthlyAttempts = monthlyRequests * attemptsPerRequest;
    if (!Number.isFinite(attemptsPerRequest) || !Number.isFinite(rowMonthlyAttempts) || rowMonthlyAttempts > 1e15) {
      base.valid = false;
      base.errors.push({ rowId: row.id, field: 'rows', message: 'Attempt volume exceeds the safe calculation limit.' });
      return base;
    }
    const cost = simulatorCostPerAttempt(row.avgInputTokensPerAttempt, row.avgOutputTokensPerAttempt, row.cachedReadSharePct, row.cacheWriteSharePct, registry, row);
    const monthlyCost = cost.usd === null ? null : rowMonthlyAttempts * cost.usd;
    if (cost.usd !== null && (monthlyCost === null || !Number.isFinite(monthlyCost))) {
      base.valid = false;
      base.errors.push({ rowId: row.id, field: 'rows', message: 'Projected row cost is not finite.' });
      return base;
    }
    if (cost.usd !== null) {
      pricedRows++;
      knownMonthly += monthlyCost ?? 0;
      monthlyPerRequest += attemptsPerRequest * cost.usd;
      if (rowMonthlyAttempts > 0) {
        inputTokensMonthly += rowMonthlyAttempts * row.avgInputTokensPerAttempt;
        outputTokensMonthly += rowMonthlyAttempts * row.avgOutputTokensPerAttempt;
        if (!Number.isFinite(inputTokensMonthly)) inputTokensKnown = false;
        if (!Number.isFinite(outputTokensMonthly)) outputTokensKnown = false;
      }
    } else if (rowMonthlyAttempts > 0) {
      unavailableNonZeroRows++;
    }
    monthlyAttempts += rowMonthlyAttempts;
    rows.push({
      rowId: row.id, role: row.role, provider: row.provider, modelId: row.modelId, tier: row.tier, modality: row.modality,
      attemptsPerRequest, monthlyAttempts: rowMonthlyAttempts, costPerAttemptUsd: cost.usd, monthlyCostUsd: monthlyCost,
      costStatus: cost.status, reason: cost.reason, pricing: cost.pricing,
    });
  }
  const allPriced = unavailableNonZeroRows === 0 && (pricedRows > 0 || monthlyRequests === 0);
  const partial = unavailableNonZeroRows > 0 && pricedRows > 0;
  const llmDaily = w.daysPerMonth > 0 ? knownMonthly / w.daysPerMonth : 0;
  base.monthlyRequests = monthlyRequests;
  base.monthlyAttempts = monthlyAttempts;
  base.rows = rows;
  base.llmMonthlyUsd = allPriced ? knownMonthly : null;
  base.knownLlmMonthlyUsd = pricedRows > 0 ? knownMonthly : null;
  base.llmDailyUsd = allPriced ? llmDaily : null;
  base.llmAnnualUsd = allPriced ? knownMonthly * 12 : null;
  base.llmPerRequestUsd = pricedRows > 0 && unavailableNonZeroRows === 0 ? monthlyPerRequest : null;
  base.costStatus = allPriced ? 'complete' : partial ? 'partial' : 'unavailable';
  base.estimatedTotalMonthlyUsd = allPriced ? knownMonthly + base.otherMonthlyCostUsd : null;
  base.tokenTotals = { inputTokens: inputTokensKnown ? inputTokensMonthly : null, outputTokens: outputTokensKnown ? outputTokensMonthly : null };
  if (!Number.isFinite(knownMonthly)) {
    base.valid = false;
    base.llmMonthlyUsd = null; base.llmDailyUsd = null; base.llmAnnualUsd = null; base.estimatedTotalMonthlyUsd = null;
    base.errors.push({ field: 'rows', message: 'Projected LLM cost is not finite.' });
  }
  return base;
}

export function compareScenarios(baseline: SimulatorScenarioResult, optimized: SimulatorScenarioResult, baselineScenario: SimulatorScenario, optimizedScenario: SimulatorScenario): SimulatorComparison {
  const sameWorkload = !!baselineScenario?.workload && !!optimizedScenario?.workload
    && baselineScenario.workload.dailyActiveUsers === optimizedScenario.workload.dailyActiveUsers
    && baselineScenario.workload.requestsPerUserPerDay === optimizedScenario.workload.requestsPerUserPerDay
    && baselineScenario.workload.daysPerMonth === optimizedScenario.workload.daysPerMonth;
  const baselineKnown = baseline.valid && baseline.estimatedTotalMonthlyUsd !== null;
  const optimizedKnown = optimized.valid && optimized.estimatedTotalMonthlyUsd !== null;
  const savingsMonthlyUsd = baselineKnown && optimizedKnown ? (baseline.estimatedTotalMonthlyUsd as number) - (optimized.estimatedTotalMonthlyUsd as number) : null;
  const savingsPercent = savingsMonthlyUsd !== null && (baseline.estimatedTotalMonthlyUsd as number) > 0 ? savingsMonthlyUsd / (baseline.estimatedTotalMonthlyUsd as number) * 100 : null;
  const notes: string[] = [];
  if (!sameWorkload) notes.push('Baseline and Optimized use different workload assumptions; savings are not directly comparable.');
  if (baselineKnown && (baseline.estimatedTotalMonthlyUsd as number) === 0) notes.push('Baseline projected cost is zero; a percentage saving is not defined.');
  if (!baselineKnown || !optimizedKnown) notes.push('Savings unavailable because one or both projected costs are unavailable or incomplete.');
  const rateVersions = new Set<string>();
  for (const result of [baseline, optimized]) for (const row of result.rows) if (row.pricing?.registryVersion) rateVersions.add(row.pricing.registryVersion);
  const pricingNote = rateVersions.size > 1 ? `Scenarios use different pricing registry versions: ${[...rateVersions].join(', ')}.` : rateVersions.size === 1 ? `Both scenarios use pricing registry ${[...rateVersions][0]}.` : 'No priced registry rates were used.';
  if (rateVersions.size > 1) notes.push(pricingNote);
  return {
    baseline, optimized, savingsMonthlyUsd, savingsPercent, comparableWorkload: sameWorkload, workloadNote: sameWorkload ? 'Same workload assumptions.' : 'Different workload assumptions.', pricingNote, notes,
  };
}

/**
 * Build editable scenario rows from observed run usage. Observed counts are copied,
 * not projected; the user can edit the copies. Requires a confirmed observed request count.
 */
export function observedScenarioRows(summary: UsageSummary | null | undefined, registry: PricingRegistry | null | undefined, requestCount: number): { rows: SimulatorRow[]; note: string } {
  if (!summary || !Array.isArray(summary.attempts) || summary.attempts.length === 0) return { rows: [], note: 'No observed model usage is available in the selected run; use Custom workload.' };
  if (!Number.isFinite(requestCount) || requestCount <= 0) return { rows: [], note: 'Enter the observed request count (a positive number) before copying run assumptions.' };
  const groups = new Map<string, { provider: string; model: string; attempts: number; input: number; inputCount: number; output: number; outputCount: number; cached: number; cachedCount: number }>();
  for (const attempt of summary.attempts) {
    const key = `${attempt.provider}\u0000${attempt.model}`;
    let group = groups.get(key);
    if (!group) {
      group = { provider: attempt.provider, model: attempt.model, attempts: 0, input: 0, inputCount: 0, output: 0, outputCount: 0, cached: 0, cachedCount: 0 };
      groups.set(key, group);
    }
    group.attempts++;
    if (attempt.inputTokens !== null) { group.input += attempt.inputTokens; group.inputCount++; }
    if (attempt.outputTokens !== null) { group.output += attempt.outputTokens; group.outputCount++; }
    if (attempt.inputTokens !== null && attempt.cachedReadTokens !== null) { group.cached += attempt.cachedReadTokens; group.cachedCount++; }
  }
  const rows: SimulatorRow[] = [];
  let index = 0;
  for (const group of groups.values()) {
    index++;
    const tier = 'standard';
    const modality = 'text';
    const match = registry?.entries?.find(entry => entry.provider === group.provider && entry.modelId === group.model && (entry.tier || 'standard') === tier && (entry.modality || 'text') === modality);
    const avgInput = group.inputCount ? group.input / group.inputCount : 0;
    const avgOutput = group.outputCount ? group.output / group.outputCount : 0;
    const cachedShare = group.cachedCount && group.input > 0 ? Math.min(100, group.cached / group.input * 100) : 0;
    rows.push({
      id: `observed-${index}`,
      role: match?.notes ? group.model : `${group.provider} / ${group.model}`,
      provider: group.provider, modelId: group.model, tier, modality,
      logicalCallsPerRequest: group.attempts / requestCount,
      extraAttemptsPerLogicalCall: 0,
      avgInputTokensPerAttempt: avgInput,
      avgOutputTokensPerAttempt: avgOutput,
      cachedReadSharePct: cachedShare,
      cacheWriteSharePct: 0,
    });
  }
  return { rows, note: `Copied from observed run (${summary.coverage}); values are editable production assumptions. Attempts are divided by ${requestCount} observed request(s); no extra retry multiplier is added.` };
}

export function defaultScenario(id: 'baseline' | 'optimized', registry: PricingRegistry | null | undefined): SimulatorScenario {
  const entry = registry?.entries?.find(item => !item.fixture) || registry?.entries?.[0];
  const provider = entry?.provider || '';
  const modelId = entry?.modelId || '';
  const tier = entry?.tier || 'standard';
  const modality = entry?.modality || 'text';
  if (id === 'optimized') {
    return {
      id, label: 'Optimized',
      workload: { dailyActiveUsers: 1000, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 },
      rows: [{
        id: 'row-1', role: 'Primary model', provider, modelId, tier, modality,
        logicalCallsPerRequest: 5, extraAttemptsPerLogicalCall: 0,
        avgInputTokensPerAttempt: 2500, avgOutputTokensPerAttempt: 800,
        cachedReadSharePct: 0, cacheWriteSharePct: 0,
      }],
    };
  }
  return {
    id: 'baseline', label: 'Baseline',
    workload: { dailyActiveUsers: 1000, requestsPerUserPerDay: 5, daysPerMonth: 30, otherMonthlyCostUsd: 0 },
    rows: [{
      id: 'row-1', role: 'Primary model', provider, modelId, tier, modality,
      logicalCallsPerRequest: 6, extraAttemptsPerLogicalCall: 0,
      avgInputTokensPerAttempt: 4000, avgOutputTokensPerAttempt: 1000,
      cachedReadSharePct: 0, cacheWriteSharePct: 0,
    }],
  };
}

function simulatorSafeText(value: unknown, limit = 4000): string {
  const text = typeof value === 'string' ? value : '';
  const cleaned = Array.from(text).filter(ch => { const code = ch.charCodeAt(0); return code >= 0x20 || ch === '\n' || ch === '\t'; }).join('').replace(/sk-[A-Za-z0-9_-]{10,}/g, '[redacted]').replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, '[redacted]').replace(/(api[_-]?key|token|password|cookie)\s*[:=]\s*[^\s,;]+/gi, '[redacted]');
  return cleaned.slice(0, limit);
}

function simulatorMarkdownRow(label: string, value: string): string {
  return `| ${label.replace(/\|/g, '/')} | ${value.replace(/\|/g, '/').replace(/\r?\n/g, ' ')} |`;
}

export function buildCapstoneReport(input: SimulatorReportInput, registry: PricingRegistry | null | undefined, comparison?: SimulatorComparison): string {
  const validInput: SimulatorReportInput = input && typeof input === 'object' ? input : { baseline: defaultScenario('baseline', registry), optimized: defaultScenario('optimized', registry), hypothesis: '', evaluationNotes: '' };
  const baselineResult = comparison?.baseline || computeScenario(validInput.baseline, registry);
  const optimizedResult = comparison?.optimized || computeScenario(validInput.optimized, registry);
  const compared = comparison || compareScenarios(baselineResult, optimizedResult, validInput.baseline, validInput.optimized);
  const lines: string[] = [];
  lines.push('# Viveka Labs capstone cost simulation report');
  lines.push('');
  lines.push('This report is local capstone reflection evidence. Projected costs are estimates from editable assumptions and a versioned local pricing registry, not a provider invoice or grade.');
  lines.push('');
  lines.push('## Context');
  lines.push('');
  lines.push(`- Project ID: ${simulatorSafeText(validInput.projectId || 'Not provided', 120)}`);
  lines.push(`- Run ID: ${simulatorSafeText(validInput.runId || 'Not provided', 120)}`);
  lines.push(`- Observed lab usage coverage: ${simulatorSafeText(validInput.observedCoverage || 'No observed run selected', 200)}`);
  lines.push(`- Pricing registry: ${simulatorSafeText(registry?.registryVersion || 'unavailable', 80)}${registry?.asOf ? ` (as of ${simulatorSafeText(registry.asOf, 40)})` : ''}`);
  lines.push(`- Currency: ${simulatorSafeText(registry?.currency || 'USD', 10)}`);
  lines.push(`- Workload comparison: ${compared.workloadNote}`);
  lines.push(`- Pricing comparison: ${compared.pricingNote}`);
  lines.push('');
  for (const result of [baselineResult, optimizedResult]) {
    const scenario = result.id === 'optimized' ? validInput.optimized : validInput.baseline;
    lines.push(`## ${result.label} scenario`);
    lines.push('');
    if (!result.valid) {
      lines.push('Scenario inputs are invalid; projected cost is unavailable.');
      for (const error of result.errors) lines.push(`- ${simulatorSafeText(error.message, 300)}`);
      lines.push('');
      continue;
    }
    lines.push('### Inputs');
    lines.push('');
    lines.push('| Assumption | Value |');
    lines.push('| --- | --- |');
    lines.push(simulatorMarkdownRow('Daily active users', String(scenario.workload.dailyActiveUsers)));
    lines.push(simulatorMarkdownRow('Requests per user per day', String(scenario.workload.requestsPerUserPerDay)));
    lines.push(simulatorMarkdownRow('Days per month', String(scenario.workload.daysPerMonth)));
    lines.push(simulatorMarkdownRow('Other monthly costs (USD)', String(scenario.workload.otherMonthlyCostUsd)));
    lines.push('');
    lines.push('| Role | Provider / model | Tier / modality | Calls / request | Extra attempts / call | Avg input tokens | Avg output tokens | Cached read % | Cache write % |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const row of scenario.rows) {
      lines.push(`| ${simulatorSafeText(row.role, 120)} | ${simulatorSafeText(row.provider, 60)} / ${simulatorSafeText(row.modelId, 160)} | ${simulatorSafeText(row.tier, 40)} / ${simulatorSafeText(row.modality, 40)} | ${row.logicalCallsPerRequest} | ${row.extraAttemptsPerLogicalCall} | ${row.avgInputTokensPerAttempt} | ${row.avgOutputTokensPerAttempt} | ${row.cachedReadSharePct} | ${row.cacheWriteSharePct} |`);
    }
    lines.push('');
    lines.push('### Projected output');
    lines.push('');
    lines.push('| Metric | Value |');
    lines.push('| --- | --- |');
    lines.push(simulatorMarkdownRow('Projected monthly requests', String(result.monthlyRequests ?? 'unavailable')));
    lines.push(simulatorMarkdownRow('Projected monthly model attempts', String(result.monthlyAttempts ?? 'unavailable')));
    lines.push(simulatorMarkdownRow('LLM monthly cost status', result.costStatus));
    lines.push(simulatorMarkdownRow('Projected LLM monthly cost (USD)', result.llmMonthlyUsd === null ? (result.costStatus === 'partial' ? `partial subtotal $${(result.knownLlmMonthlyUsd ?? 0).toFixed(6)}` : 'unavailable') : `$${result.llmMonthlyUsd.toFixed(6)}`));
    lines.push(simulatorMarkdownRow('Projected LLM daily cost (USD)', result.llmDailyUsd === null ? 'unavailable' : `$${result.llmDailyUsd.toFixed(6)}`));
    lines.push(simulatorMarkdownRow('Projected LLM annual cost (USD, 12 equal months)', result.llmAnnualUsd === null ? 'unavailable' : `$${result.llmAnnualUsd.toFixed(6)}`));
    lines.push(simulatorMarkdownRow('Projected LLM cost per request (USD)', result.llmPerRequestUsd === null ? 'unavailable' : `$${result.llmPerRequestUsd.toFixed(6)}`));
    lines.push(simulatorMarkdownRow('Projected total monthly cost including other costs (USD)', result.estimatedTotalMonthlyUsd === null ? 'unavailable' : `$${result.estimatedTotalMonthlyUsd.toFixed(6)}`));
    lines.push('');
    lines.push('| Role / model row | Attempts / request | Monthly attempts | Cost / attempt (USD) | Monthly cost (USD) | Status |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const row of result.rows) {
      lines.push(`| ${simulatorSafeText(row.role, 120)} (${simulatorSafeText(row.provider, 60)} / ${simulatorSafeText(row.modelId, 160)}) | ${row.attemptsPerRequest} | ${row.monthlyAttempts} | ${row.costPerAttemptUsd === null ? 'unavailable' : `$${row.costPerAttemptUsd.toFixed(6)}`} | ${row.monthlyCostUsd === null ? (row.reason ? `unavailable — ${simulatorSafeText(row.reason, 160)}` : 'unavailable') : `$${row.monthlyCostUsd.toFixed(6)}`} | ${row.costStatus} |`);
    }
    lines.push('');
    lines.push('### Rate provenance');
    lines.push('');
    const pricingRows = result.rows.filter(row => row.pricing);
    if (pricingRows.length) {
      lines.push('| Model | Registry version | As of | Source | Input $/M | Output $/M | Cached read $/M | Cache write $/M |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const row of pricingRows) {
        const p = row.pricing as NonNullable<SimulatorRowResult['pricing']>;
        lines.push(`| ${simulatorSafeText(row.provider, 60)} / ${simulatorSafeText(row.modelId, 160)} | ${simulatorSafeText(p.registryVersion, 80)} | ${simulatorSafeText(p.asOf, 40)} | ${simulatorSafeText(p.sourceUrl, 300)} | ${p.input} | ${p.output} | ${p.cachedRead ?? 'not listed'} | ${p.cacheWrite ?? 'not listed'} |`);
      }
    } else {
      lines.push('No priced registry rows were used.');
    }
    lines.push('');
  }
  lines.push('## Comparison');
  lines.push('');
  lines.push(`- Monthly savings (USD): ${compared.savingsMonthlyUsd === null ? 'unavailable' : `$${compared.savingsMonthlyUsd.toFixed(6)}`}`);
  lines.push(`- Monthly savings percentage: ${compared.savingsPercent === null ? 'not defined (baseline zero, unknown, or workloads not comparable)' : `${compared.savingsPercent.toFixed(2)}%`}`);
  for (const note of compared.notes) lines.push(`- ${simulatorSafeText(note, 300)}`);
  lines.push('');
  lines.push('## Excluded costs and limits');
  lines.push('');
  lines.push('- Excludes infrastructure, hosting, vector databases, external API fees unless explicitly entered as other monthly costs, taxes, discounts, subscriptions, and provider price changes.');
  lines.push('- Token and cache counts are user-editable averages; real usage may vary per request. Rates are registry snapshots, not live quotes.');
  lines.push('- A smaller or routed model is not claimed to preserve quality without evaluation.');
  lines.push('');
  lines.push('## Optimization hypothesis');
  lines.push('');
  lines.push(simulatorSafeText(validInput.hypothesis || 'Not provided.'));
  lines.push('');
  lines.push('## Student quality and evaluation notes');
  lines.push('');
  lines.push(simulatorSafeText(validInput.evaluationNotes || 'Not provided.'));
  lines.push('');
  lines.push('No automatic grading or AI-generated quality score is included.');
  lines.push('');
  return lines.join('\n');
}
