# Tests

## Unit tests (no server needed)

```bash
npm run test:unit
```

| File | Covers |
|---|---|
| `unit/diff.test.mjs` | Unified-diff parser, before/after line diff, token highlighter, every mock proposal diff |
| `unit/query.test.mjs` | Findings search, filters, sorting, URL round-trip, sanitising the `back` link |
| `unit/pull-request.test.mjs` | PR approval rules (pending, rejected, empty, forged files, duplicates), error guidance, token redaction |
| `unit/mock-api.test.mjs` | End-to-end mock API flow (scan → findings → proposal → revision → approve → PR) |
| `unit/intelligence.test.mjs` | Reference graph, evidence, risk, impact report, lifecycle |
| `unit/normalize.test.mjs` | Browser-side response validation and HTTP client errors (stubbed fetch) |
| `unit/person-a-map.test.mjs` | Adapter from Person A's wire format, fed with **real backend output** (Person A's service in-process on its fixture) |
| `unit/person-a-http.test.mjs` | Dashboard server client against Person A's **real HTTP server** (started on a random port): auth, expired scan, unknown flag/proposal, blocked proposal, live mode unconfigured, browser-origin refusal, backend down |
| `unit/safety-gate.test.mjs` | Safety Gate on demo data and real backend output: scenario choice, reasons, and agreement with the cleanup panel, Risk preview and Evidence tab for every flag |
| `unit/dashboard-service.test.mjs` | Review and PR rules on the real backend; the PR write path against an in-memory **fake** GitHub Git Data API (dedupe, single commit, blob checks, stale files, 401/403/429) |

Person A's own tests: `npm run backend:test` (27 original + 2 regression tests for the scanner fix).

## Browser tests (demo mode)

These drive a real Chrome. They need the app running in **demo (mock) mode**:

```bash
npm run dev            # in one terminal
npm run test:e2e       # in another
```

- `CHROME_PATH`: path to Chrome or Edge (default: the standard Windows Chrome path).
- `BASE_URL`: app URL (default `http://localhost:3000`).
- Screenshots go to `tests/e2e/.screenshots/` (git-ignored).

| Suite | Covers |
|---|---|
| `final-journey.e2e.mjs` | Activity page, the full 20-step demo journey, persistence across reloads and tabs, extra scenarios, accessibility, security, 11 routes × 6 screen widths |
| `dashboard.e2e.mjs` | Metrics, Run scan, refresh, empty state, responsive |
| `shell-dashboard.e2e.mjs` | Sidebar, top bar, selectors, mobile drawer, dashboard data, safety |
| `findings.e2e.mjs` | Search, filters, sorting, evidence pages, empty and scan-running states |
| `proposals.e2e.mjs` | Generation, diff viewer, include/exclude, approve/reject/revise |
| `pull-requests.e2e.mjs` | PR gating, form, confirmation, every GitHub error, retry, duplicates, success |
| `intelligence.e2e.mjs` | Dependency Detective (graph, selection, keyboard, search, zoom/pan/fit/reset, collapse, list view, zero/incomplete/runtime-key data, diff links), Evidence Intelligence, Risk Preview, Impact Report (stages, counts, Markdown copy/download), Lifecycle Timeline ordering and gaps, 5 views × 6 widths, mobile list default |

| `safety-gate-tour.e2e.mjs` | Safety Gate cards and links, decision/risk agreement with finding pages, Detective path highlight and "why it matters", guided tour (start, next, previous, reload, minimise, skip, exit, all 7 real screens, no data changed), mobile |
| `judge-demo.e2e.mjs` | The exact `docs/JUDGE_DEMO.md` script (13 steps + 3 edge flags) at desktop and mobile; fails on any request to a non-local host |

`npm run test:e2e` runs all suites in sequence and takes about 10 minutes.

The browser suites use the demo backend's test hook `sessionStorage["flagjanitor.mock.failNextPr"]` to simulate GitHub failures. Some also seed the demo backend's `localStorage` (mock data only) to reach states such as "no scans yet".

## Integrated stack (dashboard + Person A's real backend)

`backend.live.mjs` walks the 16-step journey on the real backend (offline fixture mode), plus security checks: no token in pages, storage or API responses; no direct browser calls to the backend.

Start both servers with the same secret on a **freshly started** dashboard (review state lives in server memory), then run:
```powershell
npm run dev:integrated          # or start both servers by hand (README → Run it)
$env:FLAGJANITOR_API_TOKEN = "<same secret>"; node tests/e2e/backend.live.mjs
```
With `dev:integrated` the token is generated and not shown, so set your own `FLAGJANITOR_API_TOKEN` before starting it if you want the token-leak checks (otherwise they are reported as SKIP).

Score Person A's scanner on the controlled repository: `node tests/fixtures/score-person-a.mjs`.

## Live-mode tests (against local stubs)

The `*.live.mjs` suites run the **real HTTP client** against small test stubs (`stub-*.mjs`). The stubs are not a backend implementation. Start the app in live mode pointing at the stub port, then run a suite:

```bash
# PowerShell
$env:NEXT_PUBLIC_FLAGJANITOR_API_MODE="live"; $env:NEXT_PUBLIC_FLAGJANITOR_API_URL="http://localhost:8787/api"; npm run dev
node tests/e2e/activity.live.mjs
node tests/e2e/findings.live.mjs
node tests/e2e/proposals.live.mjs
node tests/e2e/pull-requests.live.mjs
node tests/e2e/intelligence.live.mjs   # signature features when the provisional fields are absent
node tests/e2e/resilience.live.mjs     # auth/permission errors, slow, 429, 5xx, empty/malformed/incomplete, network, timeout (~40 s), double submit
node tests/e2e/dashboard.live.mjs tests/e2e/.screenshots down
node tests/e2e/stub-backend.mjs   # (separate terminal) then:
node tests/e2e/dashboard.live.mjs tests/e2e/.screenshots up
```

Most live suites start their own stub. Port 8787 must be free.

**These were never run against a real FlagJanitor backend, GitHub or Flagsmith.**

## Scanner scoring fixture

`tests/fixtures/scanner-repo/` is a small sample repository with known flag references and deliberate traps: comments, a look-alike key (`legacy_search_v1_old`), a runtime-built key, a test file, YAML config, a Markdown doc, and an excluded `src/generated/` path. `expected.json` is the ground truth. It is **not** a scanner. Once Person A's scanner runs, save its `references` per flag as JSON and score it:

```bash
node tests/fixtures/score-scanner.mjs scanner-output.json
```

The scorer lists missed references, false positives, wrong symbols and contexts, and runtime-built keys wrongly attributed to one flag. It has only been self-tested on hand-written outputs.
