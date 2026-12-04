import 'server-only';

import type { AgentUsage } from '@/server/agent/provider';

/**
 * US dollars per million tokens, Claude API list prices (checked 2026-12-03).
 * Cache writes use the 5-minute TTL (1.25x input), which is what the Anthropic adapter asks for.
 * A model missing here is priced as the most expensive one listed, so the budget errs on the safe side.
 */
interface ModelPrice {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

const PRICES: Record<string, ModelPrice> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2 },
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};

const FALLBACK_PRICE = PRICES['claude-opus-5-5'];

/** The fake provider costs nothing; every other model is priced from the table. */
export function usageCostUsd(model: string, usage: AgentUsage) {
  if (model.startsWith('fake')) return 0;
  const price = PRICES[model] ?? FALLBACK_PRICE;
  return (
    (usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheWriteTokens * price.cacheWrite +
      usage.cacheReadTokens * price.cacheRead) /
    1_000_000
  );
}

export function formatUsd(value: number) {
  return `US$${value.toFixed(2)}`;
}
