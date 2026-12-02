import 'server-only';

import type { AgentModel, AgentModelRequest, AgentModelResponse } from '@/server/agent/provider';

/**
 * Local-only stand-in (AGENT_PROVIDER=fake, never in production). No network call.
 * It calls the first tool that takes no arguments once, then answers with what it got,
 * so the tool loop, AgentRun records and the budget check can be tested without a key.
 */

function approxTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 2));
}

export const fakeModel: AgentModel = {
  name: 'fake',
  async chat(request: AgentModelRequest): Promise<AgentModelResponse> {
    const promptText = [request.stableSystem, request.dynamicSystem ?? '', ...request.turns.map((turn) => JSON.stringify(turn))].join('\n');
    const usage = { inputTokens: approxTokens(promptText), outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 };
    const alreadyCalled = request.turns.some((turn) => turn.role === 'tool_results');
    const noArgTool = request.tools.find((tool) => {
      const required = (tool.inputSchema.required as unknown[] | undefined) ?? [];
      return required.length === 0;
    });

    // A seat request walks the draft flow: read the context, then save last week's grid as a draft.
    const lastCall = [...request.turns].reverse().find((turn) => turn.role === 'assistant' && turn.toolCalls.length > 0);
    const lastCallName = lastCall && lastCall.role === 'assistant' ? lastCall.toolCalls[0]?.name : null;
    const userText = [...request.turns].reverse().find((turn) => turn.role === 'user');
    const wantsSeats = Boolean(userText && userText.role === 'user' && /座位/.test(userText.text));
    const eventKey = /eventKey 是 (\d{4}-\d{2}-\d{2})/.exec(request.dynamicSystem ?? '')?.[1];
    if (wantsSeats && eventKey && request.tools.some((tool) => tool.name === 'save_seat_draft')) {
      if (!alreadyCalled) {
        const call = { id: `fake-${Date.now()}`, name: 'get_seating_context', input: { eventKey } };
        return { assistant: { role: 'assistant', text: '', toolCalls: [call], raw: [call] }, stopReason: 'tool_use', usage, model: `fake:${request.model}` };
      }
      if (lastCallName === 'get_seating_context') {
        const result = [...request.turns].reverse().find((turn) => turn.role === 'tool_results');
        const data = result && result.role === 'tool_results' ? JSON.parse(result.results[0]?.content ?? '{}') : {};
        const base = data.currentGrid ?? data.previousWeek ?? { topRoles: [], rows: [], heroes: [] };
        const rows = (base.rows as Array<Array<Record<string, string> | null>>).map((row) =>
          row.map((seat) => ({ name: seat?.name ?? '', type: seat?.type ?? 'member', guestNumber: seat?.guestNumber ?? '', hostFor: seat?.hostFor ?? '' })),
        );
        const call = {
          id: `fake-${Date.now()}`,
          name: 'save_seat_draft',
          input: {
            eventKey,
            arrangement: { topRoles: base.topRoles, rows, heroes: base.heroes ?? [] },
            summary: '（測試草稿）沿用上一版的座位。',
            rationale: [{ target: '全部座位', reason: '測試用：沿用上一版。' }],
            openQuestions: ['（測試）攝影是誰？'],
          },
        };
        return { assistant: { role: 'assistant', text: '', toolCalls: [call], raw: [call] }, stopReason: 'tool_use', usage, model: `fake:${request.model}` };
      }
    }

    // A lasting preference in the last user turn goes to propose_memory, to exercise the memory flow.
    const lastUser = [...request.turns].reverse().find((turn) => turn.role === 'user');
    const preference = lastUser && lastUser.role === 'user' && lastUser.text.includes('以後') ? lastUser.text.replace(/^【[^】]*】/, '') : null;
    if (!alreadyCalled && preference && request.tools.some((tool) => tool.name === 'propose_memory')) {
      const call = { id: `fake-${Date.now()}`, name: 'propose_memory', input: { scope: 'seating', text: preference } };
      return { assistant: { role: 'assistant', text: '', toolCalls: [call], raw: [call] }, stopReason: 'tool_use', usage, model: `fake:${request.model}` };
    }

    if (!alreadyCalled && noArgTool) {
      const call = { id: `fake-${Date.now()}`, name: noArgTool.name, input: {} };
      return { assistant: { role: 'assistant', text: '', toolCalls: [call], raw: [call] }, stopReason: 'tool_use', usage, model: `fake:${request.model}` };
    }

    const lastResult = [...request.turns].reverse().find((turn) => turn.role === 'tool_results');
    const seen = lastResult && lastResult.role === 'tool_results' ? lastResult.results.map((result) => result.content).join(' / ') : '';
    const text = request.outputSchema ? JSON.stringify({ fake: true }) : `（測試回覆）${seen ? `工具結果：${seen.slice(0, 200)}` : '收到。'}`;
    return { assistant: { role: 'assistant', text, toolCalls: [], raw: [{ type: 'text', text }] }, stopReason: 'end', usage, model: `fake:${request.model}` };
  },
};
