/**
 * Replacing standing seating rules (ARC-009 §8.3). Pure, so it can be tested without a database.
 *
 * - A new rule about the same people as an active rule is not saved silently next to it: 阿麒 asks whether it
 *   replaces the old one or both stay.
 * - Which rules it replaces is named by id, never guessed from "the author's latest rule".
 * - Replacing your own rules, or anything as a leader, takes effect now. A member replacing a rule someone
 *   else wrote waits for a leader to confirm on the memory page; the old rule stays in force until then.
 */

export interface StandingRule {
  id: string;
  text: string;
  createdBy: string;
  authorMemberId: string | null;
  subjects: string[];
  subjectMemberIds: string[];
}

export interface RuleActor {
  name: string;
  memberId: string | null;
  isLeader: boolean;
}

export interface NewRule {
  text: string;
  /** Names as written plus the roster's full names for them. */
  subjectNames: string[];
  subjectMemberIds: string[];
  /** Rule ids the speaker wants replaced. */
  replaces: string[];
  /** The speaker said both rules should stay. */
  keepBoth: boolean;
}

export type RulePlan =
  | { action: 'duplicate'; id: string }
  | { action: 'ask'; conflicts: StandingRule[]; unknownIds: string[] }
  | { action: 'save'; replaceIds: string[] }
  | { action: 'pending'; replaceIds: string[] };

/** Same person by roster id, or the rule's text names one of the new rule's people (older rules have no ids). */
export function sharesSubject(rule: StandingRule, next: Pick<NewRule, 'subjectNames' | 'subjectMemberIds'>) {
  if (rule.subjectMemberIds.some((id) => next.subjectMemberIds.includes(id))) return true;
  return next.subjectNames.some((name) => name.length >= 2 && (rule.text.includes(name) || rule.subjects.includes(name)));
}

/** Only a bound member owns rules: an unbound LINE name could be set to anyone's name. */
export function isOwnRule(rule: StandingRule, actor: RuleActor) {
  if (!actor.memberId) return false;
  if (rule.authorMemberId) return rule.authorMemberId === actor.memberId;
  return rule.createdBy === actor.name;
}

export function planStandingRule(next: NewRule, active: StandingRule[], actor: RuleActor): RulePlan {
  const duplicate = active.find((rule) => rule.text === next.text);
  if (duplicate) return { action: 'duplicate', id: duplicate.id };

  const conflicts = active.filter((rule) => sharesSubject(rule, next));
  if (next.replaces.length === 0) {
    if (conflicts.length > 0 && !next.keepBoth) return { action: 'ask', conflicts, unknownIds: [] };
    return { action: 'save', replaceIds: [] };
  }

  const byId = new Map(active.map((rule) => [rule.id, rule]));
  const replacing = [...new Set(next.replaces)].map((id) => byId.get(id)).filter((rule): rule is StandingRule => Boolean(rule));
  const unknownIds = next.replaces.filter((id) => !byId.has(id));
  if (replacing.length === 0 || unknownIds.length > 0) return { action: 'ask', conflicts, unknownIds };

  const replaceIds = replacing.map((rule) => rule.id);
  if (actor.isLeader || replacing.every((rule) => isOwnRule(rule, actor))) return { action: 'save', replaceIds };
  return { action: 'pending', replaceIds };
}
