export interface PricingBuckets { input: number; output: number; cachedRead?: number; cacheWrite?: number }
export interface PricingEntry {
  provider: string; modelId: string; tier?: string; modality?: string; currency: string;
  asOf: string; sourceUrl: string; registryVersion: string; fixture?: boolean;
  notes?: string;
  usdPerMillion: PricingBuckets;
}
export interface PricingProviderRule {
  provider: string;
  billing: 'no_provider_token_charge';
  note: string;
  sourceUrl: string;
  asOf: string;
}
export interface PricingRegistry {
  registryVersion: string;
  currency: string;
  asOf?: string;
  sourceUrl?: string;
  entries: PricingEntry[];
  providerRules?: PricingProviderRule[];
}

export interface TokenUsageForCost {
  provider?: string;
  model?: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedReadTokens: number | null;
  cacheWriteTokens: number | null;
  pricingTier?: string;
  modality?: string;
}

export interface CostEstimate {
  usd: number | null;
  /** Integer units of 1e-15 USD (femto-USD). Exact for registry rates with up to 9 decimals per million tokens. */
  costUnits: bigint | null;
  uncachedAssumption: boolean;
  provenance: 'registry_rate' | 'local_no_token_charge' | 'unavailable';
  reason?: string;
  entry?: PricingEntry;
}

function finiteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Exact model/tier/modality matching only. Missing tier/modality defaults to standard/text. */
export function findPricing(registry: PricingRegistry, provider: string, modelId: string, tier?: string, modality?: string): PricingEntry | undefined {
  const wantedTier = tier || 'standard';
  const wantedModality = modality || 'text';
  return registry.entries.find(entry =>
    entry.provider === provider
    && entry.modelId === modelId
    && (entry.tier || 'standard') === wantedTier
    && (entry.modality || 'text') === wantedModality
    && (entry.currency || registry.currency) === 'USD'
    && finiteNonNegative(entry.usdPerMillion.input)
    && finiteNonNegative(entry.usdPerMillion.output));
}

/** Scale a USD-per-million-token rate to an integer number of femto-USD per token (1e-15 USD). */
function rateToScaled(rate: number): bigint | null {
  if (!finiteNonNegative(rate)) return null;
  const scaled = rate * 1e9;
  if (!Number.isFinite(scaled)) return null;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-4) return null;
  return BigInt(rounded);
}

export function costUnitsToUsd(costUnits: bigint): number {
  return Number(costUnits) / 1e15;
}

export function estimateAttemptCost(usage: TokenUsageForCost, entry: PricingEntry | undefined, rule?: PricingProviderRule): CostEstimate {
  if (!entry && rule && rule.billing === 'no_provider_token_charge') {
    return { usd: 0, costUnits: 0n, uncachedAssumption: false, provenance: 'local_no_token_charge', reason: rule.note };
  }
  if (!entry) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'No matching pricing registry entry for provider, model, tier and modality.' };
  if ((entry.currency || 'USD') !== 'USD') return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Registry entry currency is not USD.' };
  const { inputTokens, outputTokens } = usage;
  if (inputTokens === null || outputTokens === null) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Input or output token count was not reported.' };
  if (!Number.isInteger(inputTokens) || !Number.isInteger(outputTokens) || inputTokens < 0 || outputTokens < 0) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Token counts are not valid non-negative integers.' };
  const cachedRead = usage.cachedReadTokens;
  const cacheWrite = usage.cacheWriteTokens;
  for (const value of [cachedRead, cacheWrite]) {
    if (value !== null && (!Number.isInteger(value) || value < 0)) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Cache token count is invalid.' };
  }
  const knownRead = cachedRead ?? 0;
  const knownWrite = cacheWrite ?? 0;
  if (knownRead + knownWrite > inputTokens) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Cache token subsets exceed reported input tokens.' };
  if (knownRead > 0 && !finiteNonNegative(entry.usdPerMillion.cachedRead)) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Cached read tokens were reported but the registry has no cached-read rate.' };
  if (knownWrite > 0 && !finiteNonNegative(entry.usdPerMillion.cacheWrite)) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Cache write tokens were reported but the registry has no cache-write rate.' };
  const inputRate = rateToScaled(entry.usdPerMillion.input);
  const outputRate = rateToScaled(entry.usdPerMillion.output);
  if (inputRate === null || outputRate === null) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Registry rate has unsupported precision.' };
  const readRate = knownRead > 0 ? rateToScaled(entry.usdPerMillion.cachedRead ?? entry.usdPerMillion.input) : 0n;
  const writeRate = knownWrite > 0 ? rateToScaled(entry.usdPerMillion.cacheWrite ?? entry.usdPerMillion.input) : 0n;
  if (readRate === null || writeRate === null) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Registry cache rate has unsupported precision.' };
  const uncachedInput = inputTokens - knownRead - knownWrite;
  const units = BigInt(uncachedInput) * inputRate
    + BigInt(knownRead) * readRate
    + BigInt(knownWrite) * writeRate
    + BigInt(outputTokens) * outputRate;
  if (units < 0n) return { usd: null, costUnits: null, uncachedAssumption: false, provenance: 'unavailable', reason: 'Cost calculation produced a negative amount.' };
  const uncachedAssumption = cachedRead === null || cacheWrite === null;
  return { usd: costUnitsToUsd(units), costUnits: units, uncachedAssumption, provenance: 'registry_rate', entry };
}

export function estimateCostUsd(usage: { inputTokens: number | null; outputTokens: number | null; cachedReadTokens: number | null; cacheWriteTokens: number | null }, entry: PricingEntry | undefined): number | null {
  return estimateAttemptCost(usage, entry).usd;
}
