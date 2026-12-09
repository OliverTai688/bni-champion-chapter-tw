---
name: weekly-seating
description: Build and publish the weekly BNI 長冠軍分會 seat map end to end — layout file, production seat map, guests, proxies, duties, carried-over 長冠軍 gifts, public event page and the public 長冠軍之星 poll — then hand back the links. Use whenever the user asks for 明日座位圖／這週座位表／排座位, pastes a 人才接龍 list, or names this week's guests, 新夥伴, 代理, 值日生／聲控／攝影, 代理主席 or 英雄榜.
---

# Weekly seating

One run produces one event date (`weekId` = meeting date, `YYYY-MM-DD`). The user
usually pastes the 人才接龍 text and says "完成後給我連結".

`.env` `DATABASE_URL` is **production**. The user's request for this week's
seat map approves the writes listed in step 4 for that one date. Anything
beyond them (other dates, deleting data, changing a member who is not named)
needs a separate yes. Every helper script below is a dry run unless `--write`
is passed: run the dry run, read it, then write.

Run all scripts from the project root:
`node .claude/skills/weekly-seating/scripts/<name>.mjs ...`

## 1. Collect the inputs

Start with the watcher (read only), which gathers all four inputs from the groups and the site:
`node .claude/skills/weekly-seating/scripts/watch-inputs.mjs --week=YYYY-MM-DD`. It prints the guests
with 執事, website 代理 plus what 阿麒's digest found in the groups, the 值日生／音控／攝影 and 英雄榜
posted in the groups (latest post wins, names matched to members), the standing seating rules leaders gave
阿麒 (`standingRules`: follow them every week), members in their first month with their mentor
(`newMembers`: seat each next to the mentor), and questions it could not settle.

Then read 阿麒's talent chain book for the date (read only):
`node .claude/skills/weekly-seating/scripts/chain-guests.mjs --week=YYYY-MM-DD`.
It lists the guests the LINE groups posted (人才接龍, recorded silently by 阿麒,
PRD-009) with matched referrer and host, 待確認 flags and the date's seating
instructions. Use it as the guest list; a chain the user pastes adds to it or
overrides it. Mention 待確認 guests and seating instructions in the report.

From the user's message (ask only for what is missing and cannot be defaulted):

- Guests: name, industry, referrer (引薦人), 執事 (host). Number them 賓1, 賓2, ...
- 新夥伴 (new member) and who they sit next to.
- 代理: the website registrations, plus anyone the user names.
- 值日生, 聲控 (音控), 攝影.
- 代理主席 / 代理副主席 or other head-table changes.
- 英雄榜 chains, e.g. 冠霖👉廷軒👉育群 and 柏瀚👉黃杰👉子晏.

Nicknames: match a short name (子晏, 振綱, 志誠) to the full display name in the
roster. If two members could match, ask.

## Automatic Wednesday run

A scheduled Claude Code task (owner's decision 2026-12-09) runs this skill on Wednesdays for the next
day's meeting, without a user message. The owner's standing instruction approves the step 4 writes for
that one date. Work in the project root of the checkout the task points at, on an up-to-date `main`.

1. `watch-inputs.mjs` (no `--week`: next Thursday). Act on `action`:
   - `wait`: stop. Say which inputs are `missing`. Do not ask anyone yet.
   - `none`: stop. Nothing changed since the last build.
   - `build` / `rebuild`: do steps 1–5 below with the watcher's inputs. A rebuild re-seeds the seat map
     (step 4.2) and re-runs 4.3–4.5; publishing, gifts and the poll are done once.
   - `ask`: the inputs changed but someone edited the seat map on the site after the last build. Do not
     re-seed. Ask what to do (step 3) and list what changed.
2. After a successful build or rebuild: `watch-inputs.mjs --week=… --mark-built`.
3. Questions go to 戴宇星 by private LINE message, never to the groups:
   `ask-confirm.mjs --week=… --file=<scratchpad>/questions.txt`, read the dry run, then `--write`.
   Ask only what blocks a correct seat map: the watcher's `questions`, a 代理 or 請假 from the groups
   (`groupNotes`) that the website does not show, a guest without 執事. Short numbered lines. The same
   text is never sent twice; at most 3 messages per week. His answers come back through the groups
   (阿麒 records them) or the site, and the next run sees them as changed inputs.
4. Do not commit or push. Leave the layout file and the report for the owner.
5. End with a short Chinese summary: action, what was written to production, links, questions sent.

## 2. Read the current state (read only)

- `git fetch` and fast-forward `main` if it is behind; production runs `origin/main`.
- Previous week's `src/lib/layout-MMDD.ts` (newest one) — base for member order.
- Roster: `Member` where `category: 'member', isActive: true`.
- This week's `MeetingSession` and `Participation` rows: website 代理 are
  `status: 'substitute'` with `substituteName`; leave (請假) rows too.
- Whether the week already has a seat map, gifts, a published slug, a star poll.

## 3. Write `src/lib/layout-MMDD.ts`

Copy the previous week's file and edit. Export `ROSTER_MMDD` and `LAYOUT_MMDD`.
Header comment: date, head team, duties, guests with industry/referrer/執事,
new members, proxies, heroes. Grid is usually 9 rows x 4, no empty seats.

Placement rules and room geometry live in
`docs/02_architecture-and-rules/seating-playbook.md`. Read it before editing the
grid; 阿麒's seat drafts and the AI seating API use the same file, so a rule
change goes there, not here. In short: head table from last week, 值日/音控 at
the front of column 3, guests in front with 執事 directly behind and the
referrer beside them, 攝影 `isPhoto` on the middle aisle towards the back,
new members behind their mentors, 代理 in the last row, everyone else keeps
last week's order. In layout files 攝影 is `isPhoto: true` on a member seat.

Then retarget the current week:

- `src/lib/seating-week.ts`: import `LAYOUT_MMDD` / `ROSTER_MMDD`, set the week.
- `scripts/seed-current-layout.mjs`: the `loadTsModule('src/lib/layout-MMDD.ts')`
  line, `weekId`, `date`, `title` (`115/MM/DD 座位表`, ROC year = year − 1911),
  and `importedFrom`.

## 4. Production writes, in this order

1. New member, if any: `promote-member.mjs --week=... --name=... --industry=...`
2. Seat map: `node scripts/seed-current-layout.mjs --dry-run`, then `--write`
   (creates the session if missing, replaces older seed seat maps, bumps the version).
3. Guests: `chain-guests.mjs --week=... --out=<scratchpad>/guests.json` writes the file from the chain
   book (edit it for guests the user added or changed), then `add-guests.mjs --week=... --file=...`.
   Guests whose name is already a guest are skipped; the event's 出席與代理 tab then shows them as
   「已在來賓名單」 in its 人才接龍 card.
4. Extra 代理 named by the user (not website registrations):
   `set-substitute.mjs --week=... --name=... --proxy=<proxy's name or omit>`.
   Re-run step 2 if the layout changed because of this.
5. Duties and floor plan: `node scripts/grid-to-floor-plan.mjs --week=... --dry-run`,
   then `--write --replace`. Expect 0 unmatched.
6. Gifts: `copy-gifts.mjs --from=<last week> --to=<this week>`, then `--write`.
   Report `flaggedNotes` (e.g. 晶礦手串 9/3抽) to the user; do not drop them.
7. Publish: `publish-event.mjs --week=...`, then `--write`.
8. 長冠軍之星 poll: `open-star-poll.mjs --week=...`, then `--write`. Public (no
   vote code), open now, results after closed, all active members as candidates.

## 5. Check

- `check-layout.mjs --week=...` must pass (members once, no unknown names, 執事
  behind guests, 代理 = substitutes, 攝影 on the aisle). Fix and re-seed on errors;
  explain any warning you leave.
- `npx eslint <changed files>`, `npx tsc --noEmit`, `git diff --check`.
  Skip `pnpm build` when disk is under 5 GB free (`df -h .`); say so.
- `curl` production (https://bni-champion-chapter-tw.yzedtech.com): `/e/<slug>`,
  `/e/<weekId>`, `/e/<weekId>/vote`, `/e/<weekId>/lottery` return 200 and the
  event page contains the guests, duties and proxy names.

## 6. Report and hand back

- Write `docs/2_agent-input/generated/agent-loop/reports/report-MMDD.md` (copy the
  previous report's sections: result, changed files, validation, production
  writes, open points). No secrets, tokens or emails.
- Give the user (in Chinese):
  - 公開座位頁 `https://bni-champion-chapter-tw.yzedtech.com/e/<slug>`
  - 投票頁 `/e/<weekId>/vote`
  - 抽獎頁 `/e/<weekId>/lottery` (big screen signs in with any Google account; the
    winner is preselected from the 長冠軍之星 first place, only the gift spins)
  - 後台 `/console/events/<weekId>`, 禮物 `/console/events/<weekId>/gifts`
  - Open points: placeholder proxy names, flagged gifts, anything not verified.
- Do not commit or push until the user says so. Commit message style:
  `chore(seating): MM-DD layout with ...`. Leave unrelated uncommitted files alone.
