# MAN-001: take-seat Documentation Index

Status: Active
Date: 2026-06-17

## Purpose

This index defines the documentation structure for `take-seat`.

The project is currently a weekly BNI seating workspace. The next direction is a fuller site that gradually reveals event state through a seat map: attendance, member participation, voting, and post-event review.

## Folder Structure

| Folder | Purpose |
| --- | --- |
| `00_manual-and-index` | Documentation index, usage manuals, onboarding |
| `01_product-requirements` | Product requirements and product decisions |
| `02_architecture-and-rules` | System boundaries, domain rules, DTO contracts, privacy rules |
| `03_feature-reference` | Current feature behavior and implemented references |
| `04_ui-proposals` | Interface proposals and clickable prototypes |
| `05_execution-plans` | Batch plans and phased implementation plans |
| `08_acceptance-and-qa` | Acceptance criteria, QA scenarios, evidence requirements |
| `2_agent-input` | Agent loop instructions, generated plans, reports, screenshots |

Existing root-level docs remain references until a cleanup batch moves them.

## Current Core References

- `docs/bni-chapter-system-architecture.md` - BNI chapter system direction.
- `docs/seating-module-formalization.md` - current seating module formalization.
- `docs/rule.md` - seating rules.
- `docs/pdf-export-plan.md` - print/PDF plan.

## Live Seat Map Planning Set

- `docs/01_product-requirements/PRD-001_live-seat-map-attendance-voting.md`
- `docs/01_product-requirements/PRD-002_weekly-public-event-page-and-anonymous-star-voting.md`
- `docs/02_architecture-and-rules/ARC-001_live-seat-map-attendance-voting-architecture.md`
- `docs/02_architecture-and-rules/ARC-002_mongodb-prisma-r2-storage-architecture.md`
- `docs/02_architecture-and-rules/ARC-003_weekly-public-page-and-vote-access-architecture.md`
- `docs/02_architecture-and-rules/ARC-004_multi-day-seat-map-and-poll-targeting-architecture.md`
- `docs/02_architecture-and-rules/ARC-005_one-to-many-seat-template-event-page-architecture.md`
- `docs/03_feature-reference/REF-001_current-seating-workspace.md`
- `docs/03_feature-reference/REF-002_current-feature-inventory.md`
- `docs/03_feature-reference/REF-003_multi-date-seating-template-workflow.md`
- `docs/05_execution-plans/PLN-001_live-seat-map-attendance-voting-batch-plan.md`
- `docs/05_execution-plans/PLN-002_mongodb-prisma-r2-development-plan.md`
- `docs/05_execution-plans/PLN-003_weekly-public-page-and-star-voting-batch-plan.md`
- `docs/08_acceptance-and-qa/ACC-001_live-seat-map-attendance-voting-acceptance.md`
- `docs/08_acceptance-and-qa/ACC-002_mongodb-prisma-r2-acceptance.md`
- `docs/08_acceptance-and-qa/ACC-003_weekly-public-page-and-star-voting-acceptance.md`

## Chamber Toolbox Planning Set

- `docs/02_architecture-and-rules/ARC-006_chamber-toolbox-ssot-and-router-architecture.md`
- `docs/05_execution-plans/PLN-004_chamber-toolbox-router-migration-plan.md`
- `docs/05_execution-plans/PLN-005_router-v2-and-page-task-plan.md`
- `docs/02_architecture-and-rules/ARC-007_toolbox-implementation-conventions.md`
- `docs/08_acceptance-and-qa/ACC-004_chamber-toolbox-crud-acceptance.md`
- `docs/04_ui-proposals/UIP-001_chamber-toolbox-console.html`

## Agent Loop References

- `docs/2_agent-input/AGENTS.md`
- `docs/2_agent-input/generated/agent-loop/README.md`
- `docs/2_agent-input/generated/agent-loop/development-strategy.md`
- `docs/2_agent-input/generated/agent-loop/loop-state.json`
- `docs/2_agent-input/generated/agent-loop/report-template.md`

## Naming Conventions

Use stable prefixes:

- `MAN-###` for manual/index docs.
- `PRD-###` for product requirements.
- `ARC-###` for architecture/rules.
- `REF-###` for feature references.
- `PLN-###` for execution plans.
- `ACC-###` for acceptance and QA.

Keep filenames lowercase after the prefix and use hyphens.

## Release Set (2026-10-06)

- `docs/05_execution-plans/PLN-006_organization-release-runbook.md` - environment variables, release steps, rollback.
- `docs/08_acceptance-and-qa/ACC-005_release-hardening-and-ai-seating-acceptance.md` - security, LINE login, legacy migration, AI seating API evidence.

## LINE AI Assistant And LIFF Set (2026-11-18)

- `docs/01_product-requirements/PRD-003_line-official-account-ai-assistant-and-liff.md` - 長冠軍同行者, LINE official account, group behaviour, LIFF login.
- `docs/02_architecture-and-rules/ARC-008_line-official-account-ai-assistant-and-liff-architecture.md` - webhook, LIFF auth, agent core, tool tiers, data models.
- `docs/05_execution-plans/PLN-007_line-official-account-ai-assistant-and-liff-batch-plan.md` - batches LINE-001 to LINE-009.
- `docs/08_acceptance-and-qa/ACC-006_line-official-account-ai-assistant-and-liff-acceptance.md` - acceptance checklist.
- `docs/01_product-requirements/PRD-004_a-qi-character-and-persona.md` - 阿麒 A-Qi character, persona, voice and visual rules (v1.0).
- `docs/01_product-requirements/PRD-005_a-qi-group-understanding-and-meeting-prep-studio.md` - 阿麒 in many LINE groups, group memory, 阿麒工作室, context-aware seat map drafts.
- `docs/02_architecture-and-rules/ARC-009_a-qi-studio-group-memory-and-meeting-prep-architecture.md` - message archive, digest and meeting-prep jobs, studio data models, draft-only tools.
- `docs/05_execution-plans/PLN-008_a-qi-studio-group-memory-and-meeting-prep-batch-plan.md` - batches AQ-000 to AQ-006.
- `docs/08_acceptance-and-qa/ACC-007_a-qi-studio-group-memory-and-meeting-prep-acceptance.md` - acceptance checklist.

## Partner Knowledge And One-To-One Workbench Set (2026-12-02)

- `docs/01_product-requirements/PRD-006_partner-knowledge-and-one-to-one-consultant-workbench.md` - 阿麒 learns each partner from the one-to-one forms; 品牌顧問 workbench for one-to-one recommendations (replaces PRD-005 R6.3).
- `docs/02_architecture-and-rules/ARC-010_partner-knowledge-and-one-to-one-workbench-architecture.md` - form import, MemberProfile, consultant signals, pair scoring, stricter profile access, 阿麒 tools.
- `docs/05_execution-plans/PLN-009_partner-knowledge-and-one-to-one-workbench-batch-plan.md` - batches PK-000 to PK-004 and CW-000 (prototype) to CW-007.
- `docs/08_acceptance-and-qa/ACC-008_partner-knowledge-and-one-to-one-workbench-acceptance.md` - acceptance checklist.
- `docs/01_product-requirements/PRD-007_a-qi-weekly-deck-collection-and-assembly.md` - 阿麒 helps collect each role's slides for the weekly deck, observes one week first, then assembles on GitHub Actions when the group says to start (decided 2026-12-09).
- `docs/02_architecture-and-rules/weekly-deck-guide.md` - the 18 deck sections, weekly files, owners and naming, read by 阿麒 (`get_weekly_deck_guide`).
- `docs/02_architecture-and-rules/seating-playbook.md` - the chapter's seating rules, shared by the weekly-seating skill, 阿麒 and the AI seating API.
- `docs/05_execution-plans/PLN-010_a-qi-weekly-deck-batch-plan.md` - batches DK-000 (observation prep) to DK-008 (final deck becomes next week's base); DK-003 Linux assembly check done.
- `docs/08_acceptance-and-qa/ACC-009_a-qi-weekly-deck-acceptance.md` - acceptance checklist.
- `docs/04_ui-proposals/UIP-002_one-to-one-consultant-workbench.html` - clickable prototype of the 品牌顧問 workbench with fictional partners (CW-000).

## A-Qi Group Reminders Set (2026-12-03)

- `docs/01_product-requirements/PRD-008_a-qi-group-reminders.md` - @阿麒 turns one message into one or more group reminders, replies with a Flex table, sends them on time with @mentions; reminders viewable on the site.
- `docs/02_architecture-and-rules/ARC-011_a-qi-group-reminders-architecture.md` - Reminder and ReminderDelivery models, mention capture, reminder tools, Flex and textV2 formats, 10-minute cron, push quota guard, LIFF group-member access.
- `docs/05_execution-plans/PLN-011_a-qi-group-reminders-batch-plan.md` - batches RM-000 (decisions) to RM-005.
- `docs/08_acceptance-and-qa/ACC-010_a-qi-group-reminders-acceptance.md` - acceptance checklist.
- `docs/04_ui-proposals/UIP-003_a-qi-reminder-cards.html` - design of the compact reminder cards in 阿麒's style, Lucide icons (RM-006).

## A-Qi Talent Chain Set (2026-12-03)

- `docs/01_product-requirements/PRD-009_a-qi-talent-chain-and-seating-notes.md` - 阿麒 silently records the 人才接龍 by date (no reposting), short replies on @, a member chain page, and remembers seating instructions from any group, bound or not.
- `docs/02_architecture-and-rules/ARC-012_a-qi-talent-chain-and-seating-notes-architecture.md` - AgentNote with eventKey, the chain parser rules, merge keys, 阿麒 tools, privacy.
- `docs/05_execution-plans/PLN-012_a-qi-talent-chain-batch-plan.md` - batches TC-000 (decisions) to TC-006.
- `docs/08_acceptance-and-qa/ACC-011_a-qi-talent-chain-acceptance.md` - acceptance checklist.

## A-Qi Scope Limit (2026-12-03)

- `docs/08_acceptance-and-qa/ACC-012_a-qi-scope-limit-acceptance.md` - 阿麒 declines questions outside chapter development (investing, math, law, tax…) and points to chapter partners; rule lives in PRD-004 §五 and `A_QI_BASE_PROMPT`.

## A-Qi Site Gaps (2026-12-05)

- `docs/08_acceptance-and-qa/ACC-013_a-qi-site-gaps-acceptance.md` - 阿麒 reads confirmed partner knowledge and one-to-one pair scores (studio only, profile gate, no rapport) and 燈號 (studio: chapter; LINE private chat: own only; never in groups); 我的 AI at `/me/ai` (own data, leave/substitute by confirmation card); manual group digest (「現在整理」). Tool sets in ARC-009 §7.1.1–7.1.3 and ARC-010 §6.2.
- `docs/2_agent-input/generated/agent-loop/reports/a-qi-site-gaps-20261205.md` - what shipped, eval results, the owner's decisions (no studio reminders, MCP `save_seating` stays direct) and what is left.

## Industry Chain Knowledge (2026-12-05)

- `docs/02_architecture-and-rules/ARC-013_industry-chain-knowledge-architecture.md` - the 長冠軍產業鏈儀表板 imported into the site: ChainSnapshot, member photos in R2, business level for members (/me/chains) and relationships for in-office leaders (/console/network), 阿麒 tools, pairing on the 2026-07-14 chains.
- `docs/08_acceptance-and-qa/ACC-014_industry-chain-knowledge-acceptance.md` - acceptance checklist.

