import 'server-only';

import { prisma } from '@/server/db/prisma';
import { objectSchema, type AgentTool } from '@/server/agent/tools';
import {
  activeDeckBuild,
  collectDeckFiles,
  currentDeckBase,
  deckBuildPath,
  isDeckGroup,
  nextDeckEventKey,
  startDeckBuild,
  typicalDeckMinutes,
} from '@/server/deck/builds';
import { resolveAssignees } from '@/server/reminders/service';
import { liffLink } from '@/server/reminders/flex';

/**
 * 資訊組 says 阿麒 can start the weekly deck (PRD-007 R8, R9; PLN-010 DK-007). The answer goes out as a
 * LINE reply right away (no push quota): the progress link, the files 阿麒 found and the time it takes;
 * the server adds the @ of the reviewer under 阿麒's answer.
 */
export const startWeeklyDeckTool: AgentTool = {
  name: 'start_weekly_deck',
  description:
    '開始組裝這週的例會簡報（只在資訊組群組，已綁定姓名的人可以用）。有人說「可以開始產生簡報了」「開始組簡報」或同樣意思時用。會用這個群組這週收到的檔案和上週成品（母版）在 GitHub 上組裝，回傳進度頁連結、找到的檔案和預計時間。同一場例會正在組裝時回傳同一個連結。系統會在你的回覆後面附上進度連結並 @ 檢查人，你不用寫網址。組裝能做的：從母版和本週任何一份 pptx 取任何幾頁、照任何順序排（換封面、插入整份或某幾頁、刪段落、調順序都可以），也能把群組裡的影片（mp4）放成一頁，還能改指定頁面上的字（例如秒數，講者備註一起改）。不能做的：改圖片裡的字、做新頁，這些會列在待確認讓人組完手動補。已經組過一版、有人要改（例如補上影片）時，再用一次就會產生新的一版。',
  inputSchema: objectSchema({
    reviewer: { type: 'string', description: '檢查人的名字（訊息裡 @ 了誰就照抄 @ 文字）；沒說就給空字串，會沿用上次的檢查人' },
    eventKey: { type: 'string', description: '哪一場例會，YYYY-MM-DD；沒說就給空字串，用下一場例會' },
    instructions: {
      type: 'string',
      description:
        '這週和平常不同的流程或要求，從這則訊息和群組最近的對話整理（例如擴大來賓日：封面換成某份檔案第 1 頁、某段後面插入某份簡報、某段放哪支影片）。照原意逐點寫，寫出檔名（影片寫誰、什麼時候傳的）和傳的人；重新產生時把上一版的流程和檢查人的修改意見一起寫進來（頁碼照檢查人說的寫「第一版第幾頁」）；沒有特別要求就給空字串',
    },
  }),
  async run(input, context) {
    const value = (input ?? {}) as Record<string, unknown>;
    const chat = context.chatId ? await prisma.lineChat.findUnique({ where: { id: context.chatId } }) : null;
    if (!chat || !isDeckGroup(chat)) throw new Error('例會簡報只能在資訊組群組開始組裝。');
    if (!context.memberId || !context.memberName) {
      context.bindingHint = true;
      throw new Error('要先綁定姓名才能開始組裝簡報。');
    }

    const wanted = typeof value.eventKey === 'string' ? value.eventKey.trim() : '';
    const eventKey = /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : await nextDeckEventKey();

    // The reviewer: whoever was named or @-mentioned; otherwise the last build's reviewer.
    const name = typeof value.reviewer === 'string' ? value.reviewer.trim().slice(0, 30) : '';
    const mentions = (context.mentions ?? []).filter((mention) => mention.memberId || mention.lineUserId);
    let reviewer: { memberId: string | null; name: string; lineUserId: string | null } | null = null;
    if (name || mentions.length > 0) {
      const [found] = await resolveAssignees([name || mentions[0].text], context.mentions ?? [], {
        name: context.memberName,
        memberId: context.memberId,
        lineUserId: context.lineUserId ?? null,
        leader: Boolean(context.memberIsLeader),
      });
      if (found) reviewer = { memberId: found.memberId, name: found.name, lineUserId: found.lineUserId };
    }
    if (!reviewer) {
      const last = await prisma.deckBuild.findFirst({
        where: { chatId: chat.id, reviewerName: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { reviewerMemberId: true, reviewerName: true, reviewerLineId: true },
      });
      if (last?.reviewerName) reviewer = { memberId: last.reviewerMemberId, name: last.reviewerName, lineUserId: last.reviewerLineId };
    }

    const started = await startDeckBuild({
      chatId: chat.id,
      eventKey,
      requestedById: context.memberId,
      requestedByName: context.memberName,
      reviewer,
      instructions: typeof value.instructions === 'string' ? value.instructions : null,
    });
    if (started.kind === 'no_base') {
      return JSON.stringify({
        started: false,
        reason: '還沒有母版（上週的成品）。請幹部到阿麒工作室的「例會簡報」頁設定，或把上週的成品傳到這個群組再請幹部選它當母版。',
      });
    }

    const { build } = started;
    const link = liffLink(context.origin ?? '', deckBuildPath(build.id));
    context.deckReply = {
      link,
      reviewerName: build.reviewerName,
      reviewerLineId: build.reviewerLineId,
      eventKey: build.eventKey,
    };
    const minutes = await typicalDeckMinutes();
    return JSON.stringify({
      started: build.status !== 'failed',
      alreadyRunning: started.kind === 'running',
      eventKey: build.eventKey,
      base: `${started.base.eventKey} 的成品`,
      minutes,
      reviewer: build.reviewerName ?? '（沒有指定，請問要請誰檢查）',
      files: started.files.map((file) => ({ name: file.fileName, from: file.senderName })),
      notUsed: started.skipped,
      instructions: build.instructions,
      problem: build.status === 'failed' ? build.errors.join('；') : null,
      note:
        build.status === 'failed'
          ? '組裝沒能開始，照 problem 說明，請幹部看進度頁。'
          : '回覆時說：已開始組裝哪一天的簡報、大約幾分鐘、用了哪些檔案（照角色說，不用列完整檔名），對照簡報指南說還缺哪些角色的檔案（缺的會沿用母版），notUsed 裡的檔案為什麼沒用。不要寫網址，系統會附上進度連結並 @ 檢查人。',
    });
  },
};

/**
 * This week's deck files, picked the same way the build picks them (collectDeckFiles), so what 阿麒 says in
 * the group about who has sent what matches what the assembly will use. On 2026-12-16 阿麒 read only that
 * day's messages and told the group two files sent on 12/14 were missing.
 */
export const listWeeklyDeckFilesTool: AgentTool = {
  name: 'list_weekly_deck_files',
  description:
    '列出這週例會簡報收到的檔案：誰交的、什麼時候、檔名，以及太大沒存到或不當投稿的檔案。和組裝用的是同一套規則（從上一場例會日中午起算），只在資訊組群組可以用。被問到誰交了什麼、缺什麼、能不能開始組時，每次都先用這個查，不要沿用前面的回答。',
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '哪一場例會，YYYY-MM-DD；沒說就給空字串，用下一場例會' },
  }),
  async run(input, context) {
    const value = (input ?? {}) as Record<string, unknown>;
    const chat = context.chatId ? await prisma.lineChat.findUnique({ where: { id: context.chatId } }) : null;
    if (!chat || !isDeckGroup(chat)) throw new Error('只能在資訊組群組查這週的簡報檔案。');
    const wanted = typeof value.eventKey === 'string' ? value.eventKey.trim() : '';
    const eventKey = /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : await nextDeckEventKey();
    const base = await currentDeckBase();
    const [{ files, skipped, since }, running] = await Promise.all([
      collectDeckFiles(chat.id, eventKey, base?.key ?? null),
      activeDeckBuild(eventKey),
    ]);
    const time = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    const documents = files.filter((file) => file.ext !== 'jpg' && file.ext !== 'jpeg' && file.ext !== 'png');
    return JSON.stringify({
      eventKey,
      from: time.format(since),
      base: base ? `${base.eventKey} 的成品` : null,
      files: documents.map((file) => ({
        name: file.fileName,
        from: file.senderName,
        at: time.format(new Date(file.sentAt)),
        megabytes: file.bytes ? Math.round(file.bytes / 1e5) / 10 : null,
      })),
      photos: files.length - documents.length,
      notUsed: skipped,
      building: running ? { status: running.status } : null,
      note: '影片（mp4）會列出，組裝可以放成一頁。照片不會自動放進簡報。對照簡報指南說哪些角色已交、哪些還沒交（沒交的會沿用母版）。同名檔案傳了好幾次時，組裝會用最後一次。',
    });
  },
};
