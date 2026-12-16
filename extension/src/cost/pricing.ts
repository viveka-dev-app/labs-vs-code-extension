export interface PricingBuckets { input: number; output: number; cachedRead?: number; cacheWrite?: number }
export interface PricingEntry {
  provider: string; modelId: string; tier?: string; modality?: string; currency: string;
  asOf: string; sourceUrl: string; registryVersion: string; fixture?: boolean;
  usdPerMillion: PricingBuckets;
}
export interface PricingRegistry { registryVersion: string; currency: string; entries: PricingEntry[] }

export function findPricing(registry: PricingRegistry, provider: string, modelId: string, tier?: string, modality?: string): PricingEntry | undefined {
  return registry.entries.find(e => e.provider === provider && e.modelId === modelId && (!tier || e.tier === tier) && (!modality || e.modality === modality));
}

export function estimateCostUsd(usage: { inputTokens: number | null; outputTokens: number | null; cachedReadTokens: number | null; cacheWriteTokens: number | null }, entry: PricingEntry | undefined): number | null {
  if (!entry) return null;
  if (usage.inputTokens === null || usage.outputTokens === null) return null;
  const cachedRead = usage.cachedReadTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  if (cachedRead > usage.inputTokens || cacheWrite > usage.inputTokens) return null;
  const uncachedInput = usage.inputTokens - cachedRead - cacheWrite;
  if (uncachedInput < 0) return null;
  const readRate = entry.usdPerMillion.cachedRead ?? entry.usdPerMillion.input;
  const writeRate = entry.usdPerMillion.cacheWrite ?? entry.usdPerMillion.input;
  const inputCost = (uncachedInput * entry.usdPerMillion.input + cachedRead * readRate + cacheWrite * writeRate) / 1_000_000;
  const outputCost = usage.outputTokens * entry.usdPerMillion.output / 1_000_000;
  return inputCost + outputCost;
}