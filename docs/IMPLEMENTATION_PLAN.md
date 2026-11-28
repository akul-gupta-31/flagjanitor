# FlagJanitor – Frontend Implementation Plan

**Phase:** 7 + 8 – Activity log, integration & demo readiness (complete, awaiting final review). All planned stages done; real backend integration pending Person A.
**Owner:** Person B (Frontend & GitHub Workflow)
**Project:** Toggle Wars – Flagsmith Hackathon
**Last updated:** 2026-11-27
**Project location:** the repository root (the developers' local folder history is summarised in §0)

---

## 0. Decisions log

| Date | Decision |
|---|---|
| 2026-11-27 | Phase 1 plan approved. |
| 2026-11-27 | **Proposal editing scope:** include/exclude individual file changes, edit PR title/description, and "Request revision" with a note. **No in-browser code editor.** |
| 2026-11-27 | **Location:** project first created in a separate local folder outside the cloud-synced workspace. The original Phase 1 copy of this plan was kept outside the repository for reference. This file is now the maintained version. |
| 2026-11-27 | **Git:** initialised locally on branch `main`. No remote yet; repository name/owner to be confirmed before any push. |
| 2026-11-27 | **Routing:** separate routes as in §4. |
| 2026-11-27 | **API contract** moved to [`API_CONTRACT.md`](./API_CONTRACT.md), still **provisional**. Added a revision endpoint, `GET /scans/latest`, and `includedFiles` on approval. |
| 2026-11-27 | **Stack as scaffolded:** Next.js 16.4.6 (App Router, Turbopack, Cache Components + Partial Prefetching on by default), React 19.3, Tailwind CSS 4.3, TypeScript 5, ESLint 9, lucide-react. |
| 2026-11-27 | Mock/live separation is **enforced by ESLint** (`no-restricted-imports`): only `src/lib/api/mock-client.ts` may import `src/lib/mock-data`, UI code must import from `@/lib/api`, and the HTTP client may not import mock code. |
| 2026-11-27 | **Location changed again:** the project owner moved the project into their cloud-synced workspace. That is the only working directory from Phase 3 on; the earlier folder no longer exists. The Phase 1 plan copy at `hackathon\docs\` is historical; this file is the maintained one. |
| 2026-11-27 | **Phase 3 data layer:** `useApiQuery` keeps **one shared entry per key** (via `useSyncExternalStore`), so every component reading the same data agrees and a Retry anywhere refreshes all of them. Scan progress is shown only as reported by the API: `progress: null` gives an indeterminate bar, never an invented percentage. |
| 2026-11-27 | **UI redesign (visual direction for all later stages).** Shell: persistent sidebar (Dashboard · Findings, Feature Flags, Pull Requests · Activity · Settings pinned at the bottom) plus a top bar with Organization / Repository / Flagsmith selectors. The selectors are read-only: the API exposes one connection of each kind, and switching is configured on the backend. Mobile: slide-out drawer. Dashboard: metric cards with data-derived details, a Scan overview (status breakdown bar, stale-flag cleanup risk, scan history rebuilt from activity events; no time-series chart because no such data exists), Recent activity, and a "Flags needing attention" table. Shared badges (`StatusBadge`, `RiskBadge`, `ConfidenceMeter`) and `Menu` are for reuse in Stages 4–7. Chart fills use dedicated `--color-chart-*` tokens validated for the dark surface. New routes: `/flags` and `/pull-requests` (placeholders), `/settings` (read-only connections + API mode), `/findings/[findingId]` (preview so Inspect links resolve; full evidence view in Stage 4). |
| 2026-11-27 | **Open API question:** a flag-inventory endpoint (all Flagsmith flags, not just scanned findings) would be needed for the Feature Flags page. It is not in the provisional contract. |
| 2026-11-27 | **Phase 4 findings.** Search, classification, cleanup risk and sort live in the **URL** (`?q=&status=&risk=&sort=`), so dashboard links, bookmarks and "Back to findings" restore the exact view. Changes use `router.replace` (they don't flood history), and the pending query is kept in a ref so quick successive changes don't drop each other. The pure logic lives in `src/lib/findings/query.ts`, which also sanitises the `back` parameter: it is parsed and rebuilt, never used raw as a URL. One `FindingsTable` is shared by the dashboard and the Findings page; it switches between table and stacked rows by **card width** (container query, 56rem). The detail page shows only API data, says "Unavailable" for missing fields, states when `referenceCount` exceeds the references returned, and adds data-triggered caveats (disabled ≠ stale; missing evaluations prove nothing; no references may mean dynamic usage; inconclusive stays inconclusive). |
| 2026-11-27 | **New API questions** (API_CONTRACT.md open questions 8–11): latest *completed* scan, per-finding first/last detected, truncated reference lists, flag inventory. |
| 2026-11-28 | **Phase 5 proposals.** Route `/proposals/[proposalId]` (Findings stays highlighted in the nav). Generation is only offered on **potentially stale** findings, from the finding page's cleanup panel; likely active and inconclusive findings get an explanation and no button. Backend refusals (e.g. `proposal_unavailable`) are shown with Retry. **Diff viewer** has no dependencies (`src/lib/diff`): a unified-diff parser (old/new line numbers, hunk sections, "no newline" marker, malformed input shown raw) and an LCS fallback for `before`/`after` contents (deletions before additions, 3 lines of context). It never synthesises a diff when neither is supplied. **Include/exclude** is local UI state in `sessionStorage` per proposal (survives reloads and finding ↔ proposal navigation) and is only sent on approve (`includedFiles`) or revision (`excludedFiles`). Approve, reject and revise each need a confirmation dialog (native `<dialog>`). Approval states plainly that no repository change, Flagsmith change or PR happens. After a decision the shared query store is updated via `setQueryData` / `invalidateQuery`. |
| 2026-11-28 | **Mock limitation:** mock state lives in `sessionStorage` per browser tab, so a proposal URL opened in a *new* tab doesn't exist there. A real backend is unaffected. |
| 2026-11-28 | **Shell scroll fix (all pages).** Absolutely positioned `sr-only` labels without a positioned ancestor made the *document* taller than the fixed-height frame, so anchor jumps (and sometimes initial load) scrolled the banner and top bar out of view. Fixes: content and sidebar scroll areas are `relative`; the frame and `<html>` use `overflow-clip` (not scrollable, even programmatically). |
| 2026-11-28 | **New API questions** (API_CONTRACT.md 12–15): proposal history, diff conventions (rename/binary), async revisions, approval scope. |
| 2026-11-28 | **Phase 6 pull requests.** Route `/proposals/[proposalId]/pull-request`: an editable title (256 max) and description with session drafts; read-only destination (repository, default base branch, "source branch created by backend"); the exact approved files with read-only diffs; and excluded files listed for transparency. File selection is **locked** to the Phase 5 approval. A confirmation dialog (repo, base, title, exact files, excluded note, "not merged") has a submit guard; failures show guidance and **Try again** inside the dialog. `already_exists` and timeouts reload the proposal and show the existing PR. Pending, rejected, revision-requested and empty approvals are blocked with a reason. Entry points: the approved banner on the proposal page and the finding cleanup panel ("Create pull request" / "View pull request #N"). The Pull Requests page lists `pr_created` events from activity (no list endpoint yet). |
| 2026-11-28 | **PR security model.** The request carries **no file list**, so the backend must build the PR from the stored `includedFiles` and re-check approval server-side (API_CONTRACT.md "Endpoint 10 backend requirements"). The UI treats its own checks as UX only, warns if the backend's PR `files` differ from the approval, renders links only for http(s) URLs, and redacts token-shaped strings from error **and activity** messages (`src/lib/utils/redact.ts`). No secrets are stored in browser storage. |
| 2026-11-28 | **Demo PR failures:** a one-shot `sessionStorage["flagjanitor.mock.failNextPr"]` makes the next mock PR attempt fail with a chosen GitHub error, for testing. It isn't reachable from the UI and live mode ignores it. Mock PR URLs use `github.example`; nothing is ever sent to GitHub. |
| 2026-11-28 | **New API questions** (API_CONTRACT.md 16–21): confirm endpoint 10 requirements, richer `PullRequestInfo`, GitHub error codes, PR list, base/source branch selection, backend-written PR activity. |
| 2026-11-28 | **Phase 7 Activity log.** `/activity`: a timeline grouped by day, newest first by API timestamps, with success/failure/info status per event type (`src/lib/activity/categories.ts`). Category chips (All, Scans, Proposals, Pull requests, Connections, Failures) live in `?type=`. Entries link to the finding, proposal, PR page and the PR URL (http(s) only). Messages are redacted. "Load older events" uses the `before` cursor, and filters apply to loaded events (stated on the page). Retry and Refresh also recover connection status. No events are invented: disconnect and reclassification events don't exist in the contract (question 24). |
| 2026-11-28 | **Demo persistence.** Mock state moved from per-tab `sessionStorage` to `localStorage` with cross-tab sync (`storage` event). Proposal and PR links now work in new tabs and after a restart. It holds demo data only, and Reset clears it. Review selections, PR drafts and the PR failure hook stay in `sessionStorage`. |
| 2026-11-28 | **Phase 8 polish/safety.** A "Skip to content" link, with focus moving to `<main>`. The finding page labels the classification explanation as analysis output (may be AI-written), separate from **scanner evidence**. A safety audit over all routes found no delete, archive, merge, apply or execute controls and no "safe to delete" wording. No tokens appear in the DOM or storage, and demo mode makes no network writes or external requests. A responsive sweep of 11 routes × 6 widths found no page overflow, document scroll or table overflow. |
| 2026-11-28 | **Tests moved into the repo** (`tests/`): unit (`npm run test:unit`), browser suites in demo mode (`npm run test:e2e`, needs Chrome), and live-stub suites. Added dev-only dependencies `playwright-core` (driver only, uses installed Chrome) and `jiti` (was already a transitive dependency). The original Phase 2 browser suite was not carried over: it tested the pre-redesign shell (connection cards on the dashboard, horizontal mobile nav), and `shell-dashboard.e2e.mjs` covers the current shell. |
| 2026-11-28 | **Demo guide:** `docs/DEMO_GUIDE.md`. |
| 2026-11-28 | **Signature features (judge-ready differentiation).** All analysis is in **pure functions** in `src/lib/intelligence/` (graph, evidence, risk, impact, lifecycle), unit-tested on their own. Components only render it. The finding page gained tabs in `?tab=` (Overview · Dependency Detective · Evidence · Risk preview · Timeline). Overview is the previous page, unchanged. There is a new route `/proposals/[id]/report`. **No new endpoints are required**; everything is derived from endpoints 1, 4, 6, 7 and 11. |
| 2026-11-28 | **Dependency Detective rules.** It is labelled a *direct-reference map*. Edges come only from returned references: flag→file and file→symbol (or file→line when any reference in that file has no `symbol`). It never infers callers or indirect edges. References are deduplicated (path + line + snippet). When `referenceCount` > returned references, it says "Showing X of Y". Test and server files are detected by **path heuristics**, labelled as such. The graph is hand-built SVG (no library) with pan, wheel/button zoom, fit, reset, keyboard-focusable nodes and double-click collapse. List view is the default below 640 px or above 60 leaf nodes. |
| 2026-11-28 | **Evidence / risk rules.** No numeric score is computed; confidence is shown as the backend's. Each evidence item cites its source (scanner signal, code references, Flagsmith, scan coverage, scanner limitation). Risk uses four coarse bands. **Missing input gives `unknown`, never `low`**, and the overall level is the highest band, with `unknown` ranked above medium and low. "Low risk is not the same as safe to remove" is shown on the risk preview. The backend's explanation is shown separately and labelled as possibly AI-written; the "what to inspect next" checklist is rule-based and labelled so. |
| 2026-11-28 | **Impact report / timeline rules.** Stages come from proposal status. "Merged" is reached only when `pullRequest.status === "merged"`, and no merge time is invented. Line counts use the backend's PR `additions`/`deletions` when present, otherwise they are computed from included diffs and labelled. The Markdown is generated client-side, carries a demo notice in mock mode and contains no tokens. The timeline uses only valid timestamps from Flagsmith, the latest completed scan and activity events for this finding or flag. It lists gaps: enable/disable history, missing creation, evaluation or scan times, partial activity, and merge status. Events sharing a timestamp keep the API's real order. A failed latest-scan request no longer blocks the timeline. |
| 2026-11-28 | **Provisional data fields (demo only until agreed):** optional reference `symbol`/`context`, nullable `line`, and optional `scanCoverage` (API_CONTRACT.md questions 26–27; 28–30 propose flag history, merge status and suggested tests). Demo data includes them and is labelled demo data. A live-mode suite (`intelligence.live.mjs`) checks the features against stub data **without** them. |
| 2026-11-28 | **Fixes found while testing:** graph zoom buttons were swallowed by the canvas's pan pointer-capture (buttons are now excluded from panning); zoom controls moved to the top-left so they don't cover right-column nodes. |
| 2026-11-28 | **Judge demo script:** `docs/JUDGE_DEMO.md`. |
| 2026-11-28 | **Integration readiness audit.** This repository contains **no** GitHub, Flagsmith, scanner or AI code, and no server routes. All of that is Person A's backend. No backend was reachable and no credentials were configured, so **nothing was tested against a real service**. The audit table is in `JUDGE_DEMO.md`. |
| 2026-11-28 | **Live-response hardening.** `src/lib/api/normalize.ts` validates findings, the findings list and activity responses. Missing required fields give a clear `invalid_response` error. Missing optional detail is accepted with the gap stated in `limitations`, so it never reads as negative evidence. An empty or non-JSON `200` is rejected. Bare HTTP errors get status-specific messages. |
| 2026-11-28 | **Redaction gaps closed.** The shared `ErrorState`, connection-card errors, and scan failure reasons (dashboard and findings) now pass through `redactSecrets`. The mock's fake token is assembled at runtime, so no token-shaped literal appears in source or the production bundle; a bundle scan found no token patterns, no external API hosts and no `Authorization` header. |
| 2026-11-28 | **Dashboard "how it works" strip:** Investigate → Map → Explain → Preview → Prepare (only after approval), plus "nothing is deleted, archived, committed or merged automatically". It states the product in one line for first-time viewers. |
| 2026-11-28 | **Person A's backend integrated.** Delivered as `FlagJanitor-Person-A.zip` (kept untouched) plus `PERSON_B_HANDOFF.md`. Extracted to `person-a-backend/`, which runs as delivered except for one scanner fix (see below). Its contract (v1, snake_case, server-only bearer auth, synchronous scans, no approval/PR/revision endpoints by design) differed from the provisional draft. **Decision:** add a dashboard server layer (`src/app/api/*` → `src/server/*`) that implements the existing browser contract on top of Person A's API, so the UI keeps one typed model, tokens stay server-side, and Person A's no-browser rule holds. Approval, PRs and the human audit trail live there, as the handoff assigns them to Person B. The full compatibility audit is in API_CONTRACT.md. |
| 2026-11-28 | **Types extended, not replaced:** `RiskLevel` adds `unknown`; references gain `column`, `evidenceId`, `sdkMethod`, `patchSupported`, nullable `snippet`, kind `unresolved`; findings gain `possibleReferenceCount`, `proposalAvailable`, `blockers`, `evidenceRecords`, `explanation`, `environments`, `branchComparison`; scans gain `dataSource`/`details`; connections gain `capabilities`/`backend`; proposals gain `provenance`. All optional, so demo data and the stubs keep working. |
| 2026-11-28 | **Integration bugs found and fixed.** (1) Diff parser rejected jsdiff output (`====` banner): every real diff would show "Unparsed". (2) Scan runner never signalled completion for synchronous scans: the dashboard would not refresh. (3) Risk engine ignored *possible* references: `offer_student` showed "no references" and "runtime-built keys: unknown". (4) Response validator rejected `cleanupRisk: "unknown"`. (5) A per-environment split was shown as "enabled state unknown". (6) Unconditional "AI-generated" badge on proposal summaries: now the exact mode, or "Demo summary (sample text)" in demo mode. (7) Re-requesting a rejected proposal (same bytes) would stay rejected: now a fresh review. (8) Top bar split non-GitHub names on "/" (empty repository). (9) "took 0s" and "no references" wording. (10) Coverage shown as complete although unsupported files were never inspected: now stated. (11) Person A scanner: substring matching in text-only files (fixed in their code, regression-tested). (12) Dev server HMR reload loop after many restarts: stale `.next` cache; documented. |
| 2026-11-28 | **Honest capability gating.** "Request revision" is hidden when the backend can't produce revisions (`capabilities.proposalRevisions`). The PR page prepares the PR but explains and disables opening for the backend fixture, local checkouts, or a missing `GITHUB_WRITE_TOKEN`; the server refuses the same cases. The cleanup panel follows the backend's `proposal_available` and shows its first blocker. A banner and top-bar chip name the data source (Demo data / Backend fixture / Live API). |
| 2026-11-28 | **GitHub PRs (Person B's side).** `src/server/github.ts` (Git Data API): dedupe by branch name (proposal ID + approved-file hash); verify before-blobs at the base commit and the branch head; create blobs and check them against after-blob IDs; one commit on `base_revision`; new `flagjanitor/` branch; PR. Backend revalidation runs first. Concurrent requests share one attempt. Tested only against a fake Git Data API. A real PR needs explicit approval. |
| 2026-11-28 | **Final release-candidate audit.** Walked the full 19-step judge journey plus edge cases in a fresh browser at 1440 px and 390 px: 0 console errors, 0 external requests. Fixed:
- **Feature Flags page:** its subtitle claimed "every flag in the connected Flagsmith environment" over an unfinished-looking empty state. It now shows the flags covered by the latest scan (real counts), links to Findings, and explains why there is no live inventory.
- **Pull Requests list:** told demo users to "open a PR on GitHub". The description is now mode-specific, and the empty state links to the next action.
- **Settings:** said credentials are "never stored in this app". Since the integration, GitHub write credentials live on the dashboard's own server, so it now says "never sent to the browser".
- **Demo mode:** labelled sample explanations as "may be AI-written". They now say "sample text, not AI output". Three test assertions were updated to require the new label and the absence of the AI claim.

JUDGE_DEMO gained a 30-second pitch, a technical explanation table and prepared judge answers. |
| 2026-11-28 | **Stage 3: Safety Gate, Dependency Detective experience, guided tour.**
- **Safety Gate:** `src/lib/intelligence/safety-gate.ts` holds pure `gateDecision` (same rule as the cleanup panel), `summarizeGate` (reason quoted from a backend blocker, scanner signal, evidence or risk preview) and `pickGateScenarios` (real findings by classification, preferring the showcase flags only when their data qualifies). `components/safety-gate/safety-gate.tsx` renders the dashboard section and `GateChip` on the finding page. Demo uses legacy_search_v1 / maintenance_mode / experiment_pricing_ab; the fixture uses checkout_v2 / invoice_v2 / offer_student.
- **Detective:** path highlighting from the flag to the selection; a filled selected state; a red "!" on nodes whose references a backend blocker cites (with a legend entry); and "Why it matters" in the detail panel, tied to the Risk preview. The engine is unchanged.
- **Guided tour:** `lib/tour/tour-store.ts` (sessionStorage) and `components/tour/guided-tour.tsx`, docked above the content so it never covers the screen it points at. Seven steps; it only navigates and waits for the findings before computing targets.
- **Bugs found and fixed:** (1) after the first scan from an empty dashboard, views reading the shared latest-scan query (the Safety Gate) didn't refresh; the runner now invalidates it. (2) Evidence Intelligence said "No references in the scanned repository" for flags with possible (runtime-key) references; these are now missing evidence. (3) The tour could build a link before the findings loaded; navigation now waits. (4) A redundant screen-reader sentence repeated each gate decision. (5) A floating tour panel covered the Detective's detail panel; it's now docked. |
| 2026-11-28 | **Stage 2 (judge-ready polish on integrated data).** Audit: all five features existed and worked in demo and fixture mode, but on real backend data the Detective's reference nodes said only "line N", the proposal review showed only the backend's risk rating (not the shared risk preview), and the timeline ignored the backend's own events. Changes: (1) reference nodes carry the backend's facts ("line 4 · runtime key · R1"), and the detail panel shows evidence ID, SDK call, column, patchability, and **which backend blocker the reference causes**; (2) the graph fit keeps a gutter for the zoom controls; (3) the proposal review shows the same "What could break?" assessment as the finding; (4) the timeline maps the backend's real events (inspected, cleanup withheld, evidence rechecked/changed) with stage colours; (5) positioning wording ("Understand → Investigate → Review → Assess → Prepare a PR you approve") on the dashboard and in the page metadata; (6) JUDGE_DEMO restructured (Opening / Investigation / Intelligence / Action / Outcome), with "why a dashboard isn't enough" and per-feature integration status. |
| 2026-11-28 | **New tests:** `tests/unit/person-a-map.test.mjs` (adapter on real backend output, in-process); `tests/unit/person-a-http.test.mjs` (real backend server over HTTP: auth, errors); `tests/unit/dashboard-service.test.mjs` (review and PR rules, fake GitHub); `tests/e2e/backend.live.mjs` (16-step journey on the integrated stack, plus security); `tests/fixtures/score-person-a.mjs` (Person A's scanner scored on the controlled repository: 7/7, 0 false positives); `person-a-backend/test/person-b-fixes.test.mjs`. |
| 2026-11-28 | **New tests:** `tests/unit/normalize.test.mjs`; `tests/e2e/resilience.live.mjs` with `stub-chaos.mjs` (auth, missing repo or project, slow, 429, 5xx, empty, malformed, incomplete, network drop, timeout, double submit); `tests/e2e/judge-demo.e2e.mjs` (the documented script at desktop and mobile, failing on any external request); and the scanner fixture plus scorer in `tests/fixtures/`, excluded from tsc and ESLint. |

## 1. Repository inspection results (Phase 1 snapshot)

| Item | Finding |
|---|---|
| Project folder | `hackathon/` is **empty**: no source, no `package.json`, no config |
| Git | Not a git repository yet |
| Backend (Person A) | Nothing present locally; no endpoints, schemas, or ports to integrate against |
| Existing components / styling | None |
| Scripts (lint / type-check / build) | None yet; they will be created with the scaffold |
| Toolchain available | Node 24.21.0, npm 11.19.0, git 2.55 |
| Location | Inside a **OneDrive-synced** folder (see risks, §8) |

**Reusable functionality:** none. This is a greenfield frontend.

**Missing functionality:** all of it (Modules A–F below), plus the API layer and mock layer.

## 2. Technology stack (confirmed for an empty project)

| Area | Choice | Notes |
|---|---|---|
| Framework | Next.js (latest, App Router) | via `create-next-app` |
| Language | TypeScript (strict) | |
| Styling | Tailwind CSS | design tokens defined once in the global CSS theme |
| Icons | `lucide-react` | the only extra runtime dependency planned |
| Data fetching | native `fetch` behind a typed API client | no React Query / SWR unless a need appears |
| Diff viewer | **Custom component, no dependency** | renders unified hunks from the backend; a small in-house line diff is the fallback when only before/after text is provided |
| State | React state + a small context for the shared scan/session state | no Redux/Zustand |
| Lint / types | ESLint (Next config), `tsc --noEmit` | |

## 3. Architecture

```
Browser (Next.js UI)
   │  typed calls only
   ▼
lib/api/index.ts  ── picks implementation by NEXT_PUBLIC_FLAGJANITOR_API_MODE
   ├── httpClient.ts   → Person A's REST backend (NEXT_PUBLIC_FLAGJANITOR_API_URL)
   └── mockClient.ts   → lib/mock-data/* (simulated latency, in-session state)
```

- Both clients implement the same `FlagJanitorApi` TypeScript interface, so pages never know which one is active.
- **Mock mode is the default until the backend is live**, and the UI shows a persistent "Demo data – not a real scan" banner whenever it is active. Mock data lives only in `lib/mock-data/` and is never imported by `httpClient.ts` or by components.
- **No tokens in the frontend.** GitHub and Flagsmith credentials stay in Person A's backend. The frontend only receives display data (repo name, project name, environment).
- Every state-changing action (scan, generate proposal, approve or reject, create PR) is a user-initiated button press. Nothing is triggered automatically.

## 4. Proposed file structure (Phase 1; see README.md for the structure as built, which uses kebab-case file names)

```text
src/
├── app/
│   ├── layout.tsx                      # shell: sidebar, top bar, mock banner
│   ├── page.tsx                        # A. Dashboard
│   ├── findings/
│   │   ├── page.tsx                    # B. Scan results + filters
│   │   └── [findingId]/
│   │       ├── page.tsx                # C. Flag evidence
│   │       └── proposal/page.tsx       # D + E. Diff review, decision, PR flow
│   └── activity/page.tsx               # F. Activity log
├── components/
│   ├── layout/        Sidebar, TopBar, MockModeBanner, PageHeader
│   ├── ui/            Button, Card, Badge, Table, Dialog, Spinner, EmptyState, ErrorState
│   ├── dashboard/     ConnectionCard, StatTile, RunScanButton, ScanProgress
│   ├── findings/      FindingsTable, FindingsFilters, StatusBadge, ConfidenceBadge, RiskBadge
│   ├── evidence/      EvidenceSummary, SignalList, ReferenceList, LimitationsPanel
│   ├── diff/          DiffViewer, DiffFileList, DiffHunk
│   ├── github/        ApprovalPanel, CreatePrDialog, PrResultCard
│   └── activity/      ActivityFeed, ActivityItem
├── lib/
│   ├── api/           types-aligned FlagJanitorApi interface, httpClient, mockClient, errors
│   ├── mock-data/     connections, findings, proposals, activity (clearly fictional)
│   └── utils/         formatting (relative time), lineDiff fallback, cn()
└── types/             connection.ts, scan.ts, finding.ts, proposal.ts, activity.ts
```

## 5. Screens and behaviour

**A. Dashboard (`/`)**: GitHub repo and Flagsmith project/environment cards (connected / not connected / error), last scan time, counts for total / likely active / potentially stale / inconclusive, recent activity (last 5), and a **Run Scan** button with an in-progress state (polls scan status).

**B. Findings (`/findings`)**: a table with flag key, status, confidence, reference count, cleanup risk, and a "Inspect" action. Filters for status and risk, plus a text search on the key. Loading, empty ("no scan yet"), and error states. Status labels are exactly *Likely active / Potentially stale / Inconclusive*. There is **no "safe to delete" label anywhere**.

**C. Evidence (`/findings/[id]`)**:
- Header: key, status, confidence, risk.
- "Why this classification" rationale.
- Evidence signals, each tagged as pointing toward *stale*, *active*, or *neutral*. Signals like "disabled in production" or "no recent evaluations" are shown as **weak, non-conclusive** signals.
- Code references (file:line plus snippet).
- Scanner limitations panel, always visible.
- **Generate cleanup proposal** button.

**D. Proposal review (`/findings/[id]/proposal`)**:
- List of affected files, each with a per-file explanation.
- Unified diff viewer with a split view on wide screens.
- Developer actions: **Approve**, **Reject** (with an optional reason), and **Edit** (scope is an open question, see §9).
- Nothing is applied to the repo from this screen.

**E. Pull request**: shown only once a proposal is approved.
- A confirmation dialog summarises the files changed and states that this opens a PR (it does not merge or touch Flagsmith).
- Editable title and description, pre-filled from the proposal.
- Explicit **Create pull request** button.
- The result card shows the PR link, number, and status. Failures show the error with a retry option.

**F. Activity (`/activity`)**: a chronological feed with type filters covering repo/project connected, scan started/completed, findings generated, proposal created, approved/rejected, and PR created. Each entry has an actor and a timestamp.

## 6. API contract (PROVISIONAL)

> **Superseded: the maintained contract is [`API_CONTRACT.md`](./API_CONTRACT.md) (draft-0.2, not yet agreed with Person A).** In code, the shapes live in `src/types/*` and every endpoint path is in the `paths` object in `src/lib/api/http-client.ts`. The Phase 1 draft below is kept for history only.

> **Status: DRAFT proposal from frontend, not final.** Paths and field names are suggestions for discussion. The frontend isolates them in `lib/api/httpClient.ts` + `src/types/`, so changes are cheap. Base path is assumed to be `/api`, and all responses are JSON.

| # | Operation | Suggested call | Response (summary) |
|---|---|---|---|
| 1 | Connection status | `GET /api/connections` | `{ github: {status, repoFullName, defaultBranch}, flagsmith: {status, projectName, environmentName} }` |
| 2 | Start scan | `POST /api/scans` | `{ scanId, status: "queued" \| "running" }` |
| 3 | Scan status | `GET /api/scans/{scanId}` | `{ scanId, status, startedAt, completedAt?, progress?, error? }` |
| 4 | Findings | `GET /api/scans/{scanId}/findings` (or `/api/scans/latest/findings`) | `{ scan, summary: counts, findings: FindingSummary[] }` |
| 5 | Flag evidence | `GET /api/findings/{findingId}` | `FindingDetail` |
| 6 | Generate proposal | `POST /api/findings/{findingId}/proposals` | `CleanupProposal` |
| 7 | Decide | `POST /api/proposals/{proposalId}/decision` `{ decision: "approve" \| "reject", reason? }` | updated `CleanupProposal` |
| 8 | Create PR | `POST /api/proposals/{proposalId}/pull-request` `{ title, body }` | `{ url, number, status: "open" \| "draft", branch }` |
| 9 | Activity | `GET /api/activity?limit=&before=` | `{ events: ActivityEvent[] }` |

**Proposed core types** (to live in `src/types/`):

```ts
type FlagStatus = "likely_active" | "potentially_stale" | "inconclusive";
type Level = "high" | "medium" | "low";            // confidence and risk

interface FindingSummary {
  id: string; flagKey: string; status: FlagStatus;
  confidence: Level; referenceCount: number; cleanupRisk: Level;
}

interface FindingDetail extends FindingSummary {
  rationale: string;                                 // why it was classified this way
  evidenceSummary: string;
  signals: { label: string; detail: string; pointsTo: "stale" | "active" | "neutral"; weight: "strong" | "weak" }[];
  references: { path: string; line: number; snippet: string }[];
  flagsmith: { enabled: boolean | null; lastEvaluatedAt: string | null; createdAt: string | null };
  limitations: string[];
}

interface CleanupProposal {
  id: string; findingId: string;
  status: "pending_review" | "approved" | "rejected" | "pr_created";
  summary: string;
  files: { path: string; changeType: "modified" | "deleted";
           explanation: string; diff: string /* unified diff */ }[];
  pullRequest?: { url: string; number: number; status: string };
}

interface ActivityEvent {
  id: string; type: "repo_connected" | "flagsmith_connected" | "scan_started" | "scan_completed"
    | "findings_generated" | "proposal_created" | "proposal_approved" | "proposal_rejected" | "pr_created";
  message: string; actor: string; createdAt: string; meta?: Record<string, string>;
}
```

**Questions for Person A:**
1. Backend stack, base URL/port, and CORS. Alternatively, should the frontend proxy through Next route handlers so the browser only ever talks to its own origin?
2. Is a scan synchronous or async? The UI assumes async with polling on #3.
3. Will proposals return unified diffs, or before/after file contents? The UI can render either.
4. Is "approve" a separate backend record, or should approve + PR be one call? The UI keeps them separate for the audit trail.
5. Who writes activity events? The assumption is the backend writes them all, and the frontend only reads.
6. Error shape. Suggested: `{ error: { code, message } }` with a meaningful HTTP status.

## 7. Safety requirements → how the UI enforces them

| Requirement | Enforcement |
|---|---|
| No tokens in frontend | No credential fields or env vars in frontend code. Only `NEXT_PUBLIC_*` base URL and mode. |
| No auto delete/archive of flags | No such action exists in the UI or API client. |
| No auto repo modification | Proposal screen is read-only. Only the explicit PR button calls #8, and only after approval. |
| Explicit PR approval | PR button is disabled until the proposal is `approved`, then needs a confirmation dialog. |
| Honest uncertainty | Inconclusive is a first-class status. Weak signals are labelled weak. The limitations panel is always shown. |
| No "stale" without evidence | Status badge links to the evidence. The UI never upgrades a backend classification. |
| Mock ≠ real | Persistent mock banner. Mock repo/project names are obviously fictional. |

## 8. Technical risks

1. **OneDrive sync (reopened).** The project is back inside OneDrive. No build errors so far. If `EPERM`/file-lock errors appear during `next build`, pause OneDrive sync or exclude `node_modules` and `.next`.
2. **API contract drift.** Mitigated by the single typed client and shared types. Ideally Person A shares an OpenAPI spec or a sample JSON response for each endpoint.
3. **Mock/real confusion during the demo.** Mitigated by the banner and mode env var. Verify the mode before presenting.
4. **Diff format mismatch.** Mitigated by supporting both unified diff and before/after.
5. **Long-running scans.** Polling with timeout and error states. Optionally streaming (SSE) later if the backend supports it.
6. **No shared remote yet.** Git is initialised locally. A GitHub remote is needed before Person A and Person B can integrate (awaiting repo details from the project owner).
7. **Next.js 16 behaviour changes.** Cache Components keeps hidden routes mounted (`<Activity>`), so pages must re-fetch when they become visible again and must not rely on unmounting. `usePathname` needs a `Suspense` boundary on dynamic routes. `error.tsx` receives `retry` (not `reset`).

## 9. Open decisions for the project owner

Both Phase 1 decisions are resolved (see §0). Still open:

1. GitHub repository owner, name and visibility for the shared remote.

## 10. Implementation sequence

| Stage | Work | Output |
|---|---|---|
| 1 | Inspection + plan (this doc) | ✅ |
| 2 | Scaffold Next.js/TS/Tailwind, design tokens, app shell, UI primitives, types, API interface + mock client | ✅ runnable shell, lint/type/build passing |
| 3 | Dashboard + Run Scan with simulated progress | ✅ Module A |
| 4 | Findings table + filters, evidence page | ✅ Modules B, C |
| 5 | Proposal generation + diff viewer + approve/reject/edit | ✅ Module D |
| 6 | PR confirmation, creation, result | ✅ Module E |
| 7 | Activity log (mock client records events from stages 3–6) | ✅ Module F |
| 8 | `httpClient` wired to agreed contract; switch via env | ✅ integration-ready (tested against local stubs only; contract still provisional) |
| 9 | End-to-end demo pass, responsive check, empty/error states, final lint/type/build | ✅ demo-ready (see DEMO_GUIDE.md) |

After each stage, report what was built, the files changed, any API needs, and any known issues.

## 11. Demo script support

The mock client will support the full 9-step demo:
- A fictional repo (`demo-org/storefront-web`) and Flagsmith project (`Storefront / production`).
- About 10 flags in a realistic mix: e.g. `new_checkout_flow` likely active, `holiday_banner_2025` potentially stale, `legacy_search_v1` potentially stale with high risk, and `experiment_pricing_ab` inconclusive (referenced via a dynamic key the scanner can't resolve).
- Proposals with real-looking unified diffs.
- A mock PR URL that is clearly marked as demo.
- An activity log that updates live as actions occur during the session.
