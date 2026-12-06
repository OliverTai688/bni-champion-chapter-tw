import 'server-only';

/**
 * 阿麒's model settings (ARC-009 §8). Values come from env vars the owner sets on Vercel;
 * nothing here is a secret except ANTHROPIC_API_KEY, which is only checked for presence.
 */

export type AgentJob = 'digest' | 'meeting_prep' | 'studio_reply' | 'line_reply' | 'check';
export type AgentTrigger = 'cron' | 'leader' | 'webhook';
export type AgentProviderName = 'anthropic' | 'fake';

const DEFAULT_MODEL_DIGEST = 'claude-haiku-5-5';
const DEFAULT_MODEL_STUDIO = 'claude-sonnet-5-5';
/** Members' LINE chat: about 1/20 of Sonnet's price (ARC-009 §8.2). Leaders' requests stay on the studio model. */
const DEFAULT_MODEL_CHAT = 'claude-haiku-5-5';
const DEFAULT_DAILY_TOKEN_BUDGET = 2_000_000;
/** The owner sponsors up to US$50 a month; US$15 of it is kept for leaders' work (排座位、例會準備、提醒、交流區). */
const DEFAULT_MONTHLY_BUDGET_USD = 50;
const DEFAULT_ADMIN_RESERVE_USD = 15;

/** Which share of the monthly budget a run spends. */
export type BudgetPool = 'chat' | 'admin';

/**
 * How the Claude adapter signs in:
 * - `api_key`: ANTHROPIC_API_KEY.
 * - `federation`: Workload Identity Federation. Vercel's OIDC token for this deployment is exchanged
 *   for a short-lived Claude token; needs ANTHROPIC_FEDERATION_RULE_ID and ANTHROPIC_ORGANIZATION_ID
 *   (ANTHROPIC_SERVICE_ACCOUNT_ID and ANTHROPIC_WORKSPACE_ID are optional).
 * An API key wins when both are set, as in the SDK.
 */
export type AgentAuthMode = 'api_key' | 'federation' | 'none';

export function getAgentAuthMode(): AgentAuthMode {
  if (process.env.ANTHROPIC_API_KEY?.trim()) return 'api_key';
  if (process.env.ANTHROPIC_FEDERATION_RULE_ID?.trim() && process.env.ANTHROPIC_ORGANIZATION_ID?.trim()) return 'federation';
  return 'none';
}

export interface AgentConfig {
  provider: AgentProviderName;
  /** False when the provider cannot sign in: 阿麒 answers「AI 未設定」and skips model work. */
  configured: boolean;
  auth: AgentAuthMode;
  models: { digest: string; studio: string; chat: string };
  dailyTokenBudget: number;
  /** Hard monthly cap in US dollars, Taiwan calendar months. */
  monthlyBudgetUsd: number;
  /** Part of the monthly cap that members' chat can never spend. */
  adminReserveUsd: number;
}

/** What members' chat may spend in a month: the cap minus the admin reserve. */
export function chatBudgetUsd(config: AgentConfig) {
  return Math.max(0, config.monthlyBudgetUsd - config.adminReserveUsd);
}

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getAgentConfig(): AgentConfig {
  const requested = (process.env.AGENT_PROVIDER ?? 'anthropic').trim().toLowerCase();
  // The fake provider answers without a network call. It exists for local checks only.
  const provider: AgentProviderName = requested === 'fake' && process.env.NODE_ENV !== 'production' ? 'fake' : 'anthropic';
  const auth = getAgentAuthMode();
  const monthlyBudgetUsd = positiveNumber(process.env.AGENT_MONTHLY_BUDGET_USD, DEFAULT_MONTHLY_BUDGET_USD);
  return {
    provider,
    configured: provider === 'fake' || auth !== 'none',
    auth,
    models: {
      digest: process.env.AGENT_MODEL_DIGEST?.trim() || DEFAULT_MODEL_DIGEST,
      studio: process.env.AGENT_MODEL_STUDIO?.trim() || DEFAULT_MODEL_STUDIO,
      chat: process.env.AGENT_MODEL_CHAT?.trim() || DEFAULT_MODEL_CHAT,
    },
    dailyTokenBudget: positiveInt(process.env.AGENT_DAILY_TOKEN_BUDGET, DEFAULT_DAILY_TOKEN_BUDGET),
    monthlyBudgetUsd,
    adminReserveUsd: Math.min(positiveNumber(process.env.AGENT_ADMIN_RESERVE_USD, DEFAULT_ADMIN_RESERVE_USD), monthlyBudgetUsd),
  };
}

/** Members' LINE chat spends the chat share; everything else is leaders' work. Callers may say otherwise. */
export function defaultPoolForJob(job: AgentJob): BudgetPool {
  return job === 'line_reply' ? 'chat' : 'admin';
}

/** Reading group messages uses the small model, members' chat the chat model, everything else the studio model. */
export function modelForJob(config: AgentConfig, job: AgentJob, pool: BudgetPool = defaultPoolForJob(job)) {
  if (job === 'digest') return config.models.digest;
  return pool === 'chat' ? config.models.chat : config.models.studio;
}

export const AI_NOT_CONFIGURED_TEXT = 'AI 未設定。群組記錄和快速指令照常運作。';
