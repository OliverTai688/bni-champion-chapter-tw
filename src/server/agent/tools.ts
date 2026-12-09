import 'server-only';

import type { AgentToolSpec } from '@/server/agent/provider';
import type { MentionRef } from '@/server/reminders/service';

/**
 * Tools 阿麒 can call (ARC-009 §7.1). The server picks the tool set for each job; the model
 * cannot reach tools outside it. No tool writes official data: seat maps, group messages and
 * pushes only change through a leader's server action.
 */

export interface AgentToolContext {
  /** Leader who started the work, when a leader did. Tools never take "who" from model input. */
  leaderName?: string | null;
  chatId?: string | null;
  eventKey?: string | null;
  /** The leader's 交流區 post being answered; set by the server, used as the memory's source. */
  sourcePostId?: string | null;
  /** Site origin, for absolute links in LINE answers. */
  origin?: string | null;
  /** Site origin for answers read on the website (studio, 我的 AI): plain links, no LIFF. */
  siteOrigin?: string | null;
  /** Set by runAgent: the AgentRun this work is recorded in. */
  runId?: string | null;
  /** Drafts saved during this run, filled by the draft tools so the reply can link to them. */
  savedDraftIds?: string[];
  /** The bound member talking to 阿麒 in LINE (from MemberIdentity, never from message text). */
  memberId?: string | null;
  memberName?: string | null;
  lineUserId?: string | null;
  /** That member has a current leadership term. */
  memberIsLeader?: boolean;
  /** People @-mentioned in the LINE message, as LINE reported them (PRD-008 R1.3). */
  mentions?: MentionRef[];
  /** Set by the reminder tools: which card to attach after the answer (PRD-008 R2). */
  reminderCard?: { kind: 'added' | 'list'; ids: string[] } | null;
  /** The recorded LineMessage this answer is about, so notes can point at their source (PRD-009). */
  lineMessageId?: string | null;
  /** Who is talking: the member's name, else their LINE name (bound or not). For crediting notes only. */
  authorName?: string | null;
  /** The AgentPost holding the request, set for everyone (sourcePostId stays leader/bound-only). */
  threadPostId?: string | null;
  /** Set by the talent chain tools: which chain card to send after the answer (PRD-009 R2). */
  chainCard?: { kind: 'added' | 'list'; eventKey: string; ids: string[] } | { kind: 'upcoming' } | null;
  /**
   * The leader who asked passes getProfileAccess() (a current leadership term, allowlist or the admin password).
   * Set by the studio server action only; the partner knowledge tools refuse without it.
   */
  profileAccess?: boolean;
  /** Set by propose_attendance on 我的 AI: confirmation cards to show under the answer. */
  proposedNoteIds?: string[];
  /** Set when an unbound person's instruction was recorded: the reply ends with the binding link (PRD-009 R4.3). */
  bindingHint?: boolean;
  /** Set by start_weekly_deck: the server adds the progress link and the @ of the reviewer (PRD-007 R9). */
  deckReply?: { link: string; reviewerName: string | null; reviewerLineId: string | null; eventKey: string } | null;
}

export interface AgentTool extends AgentToolSpec {
  /** Returns text (usually JSON) for the model. Throwing marks the result as an error. */
  run(input: unknown, context: AgentToolContext): Promise<string>;
}

/** Schema helper: strict tool use needs `additionalProperties: false` and every property required. */
export function objectSchema(properties: Record<string, Record<string, unknown>> = {}) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export function toolSpecs(tools: AgentTool[]): AgentToolSpec[] {
  return tools.map(({ name, description, inputSchema, strict }) => ({ name, description, inputSchema, strict }));
}

/** A read-only tool every job may use. Later batches add the digest and studio tool sets. */
export const currentTimeTool: AgentTool = {
  name: 'get_current_time',
  description: '取得現在的台灣時間（日期、星期、時間）。',
  inputSchema: objectSchema(),
  async run() {
    const now = new Date();
    const format = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return JSON.stringify({ taipei: format.format(now), iso: now.toISOString() });
  },
};
