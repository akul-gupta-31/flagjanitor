# FlagJanitor

**A developer-controlled cleanup assistant for Flagsmith feature flags.** Built for the Toggle Wars – Flagsmith Hackathon.

FlagJanitor connects a GitHub repository with a Flagsmith project. It:
1. finds where each flag is used in code
2. sorts flags into **likely active**, **potentially stale** or **inconclusive**, showing the evidence and its limits
3. drafts cleanup changes for potentially stale flags, which a developer reviews file by file
4. after an explicit approval, opens a pull request

It never deletes or archives flags, never edits the repository directly, never merges, and never calls a flag "safe to delete".

> **One application, two contributions.** The dashboard and its server layer are Person B's. Person A's backend is in [`person-a-backend/`](person-a-backend/) (original: `FlagJanitor-Person-A.zip`, unchanged). It contains the scanner, Flagsmith adapter, decision policy, grounded explanations and proposal generation. They have been tested together on the backend's offline fixture. **Real GitHub, Flagsmith and AI-provider calls have not been tested**, because no credentials were available. See [Status](#status).

## Demo video

[`submission/FlagJanitor_Demo.mp4`](submission/FlagJanitor_Demo.mp4): a 2:42 screen recording of the real app in demo mode (captions in [`submission/VIDEO_SCRIPT.md`](submission/VIDEO_SCRIPT.md)). The pull request in the video is the labelled demo PR, not a real GitHub PR.

## How FlagJanitor uses Flagsmith

- **Reads, never writes.** Person A's backend uses the Flagsmith Management API to read the project, its environments, and each flag's per-environment state: default on/off, segment rules, identity overrides and prerequisites.
- **Owner intent.** A `[cleanup:on]` or `[cleanup:off]` marker in a flag's description (or a lifecycle stage such as `to_remove`) counts as a retirement signal. A cleanup is only proposed when every environment agrees with it and no segment rule, override or prerequisite would change behaviour.
- **Who would notice?** For flags with segment rules, the branch comparison shows which audience would get different behaviour after a cleanup (for example, the "Legacy billing" segment in the backend fixture).
- **Never changes Flagsmith.** Flags are not archived or deleted. The impact report reminds you to archive manually once the cleanup PR is merged and deployed.
- Evaluation history isn't read, so the UI shows it as unknown rather than as "never evaluated".

## Run it

Requires Node.js 22.9+ (Person A's backend needs it).

| Mode | What you get | Command |
|---|---|---|
| **Demo** (default) | Rich sample data for every feature, entirely in the browser. Best for the judge demo. | `npm install` then `npm run dev` → <http://localhost:3000> |
| **Backend fixture** | Person A's **real** scanner, policy and diff generator, run on its built-in sample repository and invented Flagsmith records. No credentials needed. | `npm install`, `npm run backend:install`, then `npm run dev:integrated` |
| **Live** | A real repository and Flagsmith project. Needs credentials (below). | Configure `person-a-backend/.env` and `.env.local`, then `npm run dev:integrated` |

`npm run dev:integrated` starts both servers. It generates a session token for the two (never shown or saved) unless `FLAGJANITOR_API_TOKEN` is set. Ctrl+C stops both.

**Running them separately** (two terminals, PowerShell). Use the same secret in both:
```powershell
# Terminal 1: Person A's backend (http://127.0.0.1:4317)
cd person-a-backend; $env:FLAGJANITOR_API_TOKEN = "<secret>"; npm start
# Terminal 2: the dashboard in live mode
$env:NEXT_PUBLIC_FLAGJANITOR_API_MODE = "live"; $env:FLAGJANITOR_API_TOKEN = "<secret>"; npm run dev
```

The top bar always names the data source: **Demo data**, **Backend fixture** or **Live API**. In fixture and live mode a banner explains it. If the backend is down, the dashboard shows the error with Retry; it never falls back to demo data.

> **Troubleshooting (Windows dev server):** if a page keeps reloading itself (the browser console shows `HMR hash mismatch`), stop `npm run dev`, delete the `.next` folder and start again. It's a stale dev cache, usually after switching modes.

**Presenting it?** See [`docs/JUDGE_DEMO.md`](docs/JUDGE_DEMO.md) (3–4 minute script) and [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md).

## Start here

- **Safety Gate** (top of the dashboard): three real findings, one that can proceed to review, one withheld, one needing investigation, each with its reason quoted from the data.
- **Take the guided tour** (dashboard button): a seven-step walkthrough of the real screens. It only navigates and never acts for you.

## Signature features

These five features are available on every finding as tabs (Overview · Dependency Detective · Evidence · Risk preview · Timeline) and on each proposal's impact report:

- **Dependency Detective:** an interactive *direct-reference map* from the flag to its files to the functions (or lines) that read it.
  - Click any node for details and source snippets. Search highlights matches. Zoom, pan, fit and reset the view, and collapse or expand files.
  - Switches to a list view on small screens and for large graphs.
  - It never draws indirect dependencies it can't see, and it says so.
- **Evidence Intelligence:** the scan's facts sorted into *supporting*, *contradicting* and *missing* evidence, each with its source.
  - Shows a rule-based "what to inspect next" checklist.
  - The backend's explanation is shown separately and labelled as possibly AI-written.
  - FlagJanitor computes no score of its own.
- **"What could break?" Risk Preview:** coarse low/medium/high/**unknown** bands with reasons, covering:
  - files, references, conditions, tests, server-side code, runtime-built keys, scan completeness and the backend's own risk rating
  - Missing data is rated *unknown*, never *low*.
  - A compact version sits next to "Generate cleanup proposal".
- **Cleanup Impact Report:** proposed → approved → PR created → merged (only when the backend reports a merge).
  - Lists included and excluded files, references addressed and remaining, tests and remaining risks.
  - Export with Copy Markdown or Download .md.
- **Lifecycle Timeline:** only events with real timestamps (Flagsmith, scan, activity log). Missing history is listed explicitly as gaps.

## Key features

- **Dashboard:** scan metrics from real scan data, Run scan with live progress, scan overview, recent activity, and flags needing attention.
- **Findings:** search, classification and risk filters, sorting. The view is saved in the URL, so dashboard links and the back button keep your filters.
- **Evidence pages:** the analysis explanation (labelled separately from scanner evidence), evidence signals with strength, code references with file and line, scanner limitations, and caveats such as "disabled is not stale".
- **Cleanup proposals:** generated only for potentially stale flags.
  - A GitHub-style diff viewer with no added library: unified diffs or before/after contents, line numbers, highlighting.
  - Include or exclude individual files.
  - Approve, reject or request a revision, each with a confirmation dialog.
- **Pull requests:** created only from approved proposals, with exactly the approved files.
  - Editable title and description, and a final confirmation.
  - Clear GitHub error handling with retry, duplicate protection, and a success page.
- **Activity log:** timeline grouped by day, success/failure/info status, category filters, links to findings, proposals and PRs, and loading older events.
- **Settings:** read-only connection and API status. Tokens are never shown.

## Tech stack

Next.js 16 (App Router, Turbopack, Cache Components) · React 19 · TypeScript (strict) · Tailwind CSS 4 · lucide-react icons. No UI, data-fetching or diff libraries.

## Architecture

```text
Browser (Next.js UI) ── typed calls only (FlagJanitorApi)
   src/lib/api: chosen by NEXT_PUBLIC_FLAGJANITOR_API_MODE
   ├── mock-client  → demo backend in the browser (demo mode)
   └── http-client  → /api on the same origin (no tokens in the browser)
                         │
Dashboard server (Person B) ── src/app/api/* route handlers, src/server/*
   ├── person-a/client.ts → Person A's backend, server-to-server, Bearer token
   ├── person-a/map.ts    → snake_case v1 → dashboard types (nothing invented)
   ├── store.ts           → current scan, human review, PR records, human activity
   └── github.ts          → pull requests for approved proposals (GITHUB_WRITE_TOKEN)
                         │
Person A's backend ── person-a-backend/ (Node, port 4317, read-only)
   scanner (TypeScript AST) · Flagsmith adapter · decision policy
   grounded brief (optional model, deterministic fallback) · proposals · revalidation
```

- **Who does what** (per Person A's handoff): Person A reads code and Flagsmith, classifies, explains and drafts. Person B owns the review, the approval, GitHub writes and the human audit trail.
- The browser never talks to Person A's backend, which refuses browser-origin requests anyway. Tokens live only in server environment variables. ESLint forbids browser code from importing `src/server`, and forbids the server layer from importing demo data.
- Demo mode and the server layer **never share code**. When the backend fails in live mode, the error is shown with Retry; there is no silent fallback to demo data.
- A shared query store (`useApiQuery`) keeps every view of the same data consistent.

### Project structure

```text
person-a-backend/               # Person A's backend (working copy; see CHANGES_BY_PERSON_B.md)
FlagJanitor-Person-A.zip        # Person A's original delivery, untouched
PERSON_B_HANDOFF.md             # Person A's API handoff
scripts/dev-integrated.mjs      # Starts backend + dashboard together
src/
├── app/                        # Routes (pages) + api/ (dashboard server routes)
├── server/                     # SERVER ONLY: Person A client + mapping, review state, GitHub PRs
├── components/                 # layout, dashboard, findings, intelligence, proposals, pull-requests, activity, ui
├── lib/
│   ├── api/                    # Browser API: contract, http-client, mock-client, normalize, errors, config
│   ├── intelligence/           # Pure functions: reference graph, evidence, risk, impact report, lifecycle
│   ├── mock-data/              # DEMO DATA ONLY
│   └── diff/ findings/ activity/ github/ hooks/ utils/
└── types/                      # Dashboard data model
tests/                          # unit, browser (demo), integrated (real backend), live-stub suites
docs/                           # API_CONTRACT, IMPLEMENTATION_PLAN, JUDGE_DEMO, DEMO_GUIDE
```

## Configuration

Copy `.env.example` to `.env.local` (git-ignored). Two kinds of settings:

| Variable | Where it lives | Purpose |
|---|---|---|
| `NEXT_PUBLIC_FLAGJANITOR_API_MODE` | browser bundle (not secret) | `mock` (default) or `live` |
| `FLAGJANITOR_BACKEND_URL` | dashboard server | Person A's backend (default `http://127.0.0.1:4317`) |
| `FLAGJANITOR_API_TOKEN` | dashboard server **and** backend | Shared bearer secret; must match on both |
| `FLAGJANITOR_BACKEND_MODE` / `FLAGJANITOR_BACKEND_REPOSITORY` | dashboard server | Force `demo` (fixture) or `live`, and which repository alias |
| `GITHUB_WRITE_TOKEN` | dashboard server | Opening PRs for approved proposals. Empty = PRs can be prepared, not opened |

### Configuring credentials

Never put a secret in a `NEXT_PUBLIC_` variable, chat, an issue or a commit.

| Credential | Set in | Used for | Minimum access |
|---|---|---|---|
| `FLAGSMITH_MANAGEMENT_TOKEN`, `FLAGSMITH_PROJECT_ID` (+ `FLAGSMITH_EXPECT_ENV_IDS`) | `person-a-backend/.env` | Reading flags, environments, segment rules and overrides | Read-only. FlagJanitor never changes flags |
| `FLAGJANITOR_REPOS` (+ `GITHUB_READ_TOKEN` for private repos) | `person-a-backend/.env` | Which repository to scan (GitHub or a local checkout) | Read-only contents |
| `OPENAI_API_KEY` or `FLAGJANITOR_MODEL_BASE` (optional) | `person-a-backend/.env` | Model-selected citations; falls back to a labelled deterministic brief | Server-side only |
| `GITHUB_WRITE_TOKEN` | dashboard `.env.local` | Branch, commit and PR for approved files | Fine-grained, that repository only: Contents read/write, Pull requests read/write. No admin, no merge |
| `FLAGJANITOR_API_TOKEN` | both | Dashboard-to-backend authentication | Long random value |

See `person-a-backend/.env.example` and `PERSON_B_HANDOFF.md` for the backend's variables.

## Scripts and testing

| Command | What it does |
|---|---|
| `npm run dev` | Dashboard (demo mode unless configured) |
| `npm run dev:integrated` | Person A's backend + dashboard in live mode |
| `npm run backend:install` / `backend:start` / `backend:test` | Person A's backend: install, run, its own tests |
| `npm run lint` / `typecheck` / `build` / `check` | Quality gates |
| `npm run test:unit` | Unit suites, including the Person A adapter and real-HTTP client tests (they start the backend themselves) |
| `npm run test:e2e` | Browser suites against a dev server in demo mode (needs Chrome) |

The integrated browser suite (`tests/e2e/backend.live.mjs`), the live-stub suites and the scanner scoring fixture are described in [`tests/README.md`](tests/README.md).

## Test results (latest run)

| Suite | Result | What it exercises |
|---|---|---|
| Lint, typecheck, production build | Pass | — |
| Unit tests (`npm run test:unit`) | 10/10 suites | Diff parser, queries, PR rules, intelligence, Safety Gate, response validation, Person A adapter (on real backend output), real-HTTP backend client, server PR rules with a fake GitHub |
| Person A's backend tests (`npm run backend:test`) | 29/29 | Scanner, decision policy, grounded brief, Flagsmith and repository adapters (with fakes) |
| Scanner accuracy (`node tests/fixtures/score-person-a.mjs`) | 7/7 found, 0 false positives | Controlled repository with look-alike keys, comments, runtime-built keys, wrappers |
| Browser tests, **demo mode** (`npm run test:e2e`) | 9/9 suites, 650 checks | Every page and workflow, the judge script at desktop and mobile, the Safety Gate and tour |
| Browser tests, **dashboard + Person A's real backend** (offline fixture) | 46/46 checks | The 16-step journey, plus security (no token in the browser, no direct backend calls) |
| Browser tests, live HTTP client against local stubs | 88/88 checks | Errors, timeouts, rate limits, malformed data, duplicates |
| **Real GitHub / Flagsmith / AI model** | **Not tested** | No credentials were configured |

## Safety principles

1. No flag is ever deleted or archived, and no repository file is changed directly.
2. Nothing is committed or merged automatically. Creating a PR does not merge it.
3. Proposed code is displayed, never executed.
4. A PR needs an **approved** proposal, a final confirmation and a fresh backend revalidation, and contains **only** the approved files. The browser's request carries no file list; the server builds the PR from the stored approval and checks every file's bytes against the reviewed blob IDs.
5. There is no "safe to delete" label. Disabled flags and low evaluation counts are shown as **weak** signals only.
6. Inconclusive findings stay inconclusive and are never offered for cleanup.
7. How an explanation was produced is labelled exactly ("Deterministic · no model used" or "Model-selected citations · grounded"), and scanner evidence and limitations are always visible.
8. No secrets in the frontend. Token-like strings are redacted from displayed messages.

## Status

| | |
|---|---|
| **Verified end to end: dashboard + Person A's real backend (offline fixture)** | Scan, five findings, evidence, blockers, branch comparison, Dependency Detective, Evidence Intelligence, Risk Preview, Timeline, real proposal and diff, approval, PR preparation (opening refused for the fixture, by design), impact report, activity log (`tests/e2e/backend.live.mjs`, 35 checks). Error paths (wrong or missing token, backend down, expired scan, unknown flag or proposal, blocked proposal, live mode unconfigured) checked over real HTTP (`tests/unit/person-a-http.test.mjs`) |
| **Verified with test doubles only** | GitHub PR creation (branch, single commit, PR, deduplication, stale-file detection, blob checks, 401/403/429 handling) against an in-memory **fake** Git Data API. Live-mode data shape: a fixture scan relabelled as live |
| **Implemented and tested in demo mode** | Every UI flow and all five signature features with rich sample data |
| **Never tested against the real service** | GitHub (read and write), the Flagsmith Management API, the AI model. No credentials were available. Person A's adapters for them exist and have Person A's own unit tests |
| **Not available from the backend** | Flagsmith evaluation history and creation dates; function names for references; proposal revisions; PR merge status; flag inventory (Feature Flags page). Shown as unknown or unavailable, never invented |

Open questions and the full compatibility audit are in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md).
