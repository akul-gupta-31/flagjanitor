# FlagJanitor: Judge Demo

**Understand your feature flags. Investigate their dependencies. Review the evidence. Assess cleanup risks. Prepare safer, developer-approved cleanup pull requests.**

A developer-controlled cleanup assistant for Flagsmith feature flags. It shows *why* a flag looks stale, *what* removing it would touch, and turns an approved cleanup into a pull request. Nothing changes without a developer's explicit approval.

> **Two ways to run it.**
> - **Demo mode** (the main script below): rich sample data for every feature, entirely in the browser.
> - **Backend fixture**: Person A's **real** scanner, policy and diff generator, run on its built-in sample repository (the optional segment below).
>
> Neither touches real GitHub or Flagsmith, and neither has been tested against them: no credentials were available. Every page names its data source. See [Mock versus real](#mock-versus-real-capabilities).

## 30-second pitch

> Feature flags are easy to add and risky to remove: a disabled flag might be dead code, or someone's incident fallback. **FlagJanitor** joins Flagsmith configuration with a scan of your code. It maps where each flag is used, splits the evidence into for, against and *missing*, and previews what a cleanup could break. Its Safety Gate says plainly when a cleanup can go to review, when it must stop, and when there isn't enough evidence to decide. For developers and platform teams who want flag hygiene **without** giving a tool permission to delete flags or push to main: every change is a diff you review, approve file by file and confirm as a pull request.

## The problem

Feature flags are cheap to add and expensive to remove. Old flags pile up: dead branches, confusing conditionals, kill switches nobody remembers. Removing them is risky because nobody is sure what still depends on them:
- "Disabled in production" might mean dead, or it might be the incident fallback.
- "No references found" might mean unused, or it might be a runtime-built key the scanner can't see.

Most cleanup tools answer with a confidence score and a delete button. FlagJanitor answers with evidence, an honest list of what it doesn't know, and a reviewable pull request.

## Who it's for

- **Developers** who own a codebase and want to remove flag debt without breaking production.
- **Tech leads and reviewers** who need to see why a cleanup is proposed and what it changes before approving.
- **Platform teams** running Flagsmith who want flag hygiene without giving a tool write access to flags or `main`.

## Why an ordinary flag dashboard is not enough

A flag dashboard shows *configuration*: on or off, per environment, maybe an evaluation count. It can't tell you:
- **where the flag lives in code**, and which functions or routes change when it goes
- **whether the evidence actually agrees**: disabled but still read by a server route; owner-marked for cleanup but overridden for one customer segment
- **what is unknown**: unscanned files, runtime-built keys, missing evaluation history
- **what a cleanup would change** and whether anyone would notice

FlagJanitor joins Flagsmith configuration with a code scan, then keeps a human in charge of every change.

## How FlagJanitor investigates a flag

1. **Read:** Flagsmith state per environment, including segment rules and overrides, plus a scan of the repository at a pinned commit.
2. **Map:** every direct reference: file, line, SDK call, and whether it sits in a condition.
3. **Weigh:** evidence for and against staleness, and the evidence that is missing.
4. **Decide conservatively:** a cleanup is offered only when nothing blocks it. Otherwise the blockers are shown, each citing its evidence.
5. **Propose:** a syntax-checked diff, bound to the exact base commit and evidence.
6. **Hand over:** the developer reviews each file, excludes what they want, approves, and confirms the PR.

## What makes FlagJanitor different

1. **It shows its evidence, including what's missing.** Every finding is split into supporting, contradicting and *missing* evidence, each with its source.
2. **It never invents certainty.**
   - There is no "safe to delete" label and no computed score.
   - Missing data is shown as **Unknown**, never as **Low**.
   - Inconclusive stays inconclusive and can't be cleaned up.
3. **It maps what a cleanup touches before drafting anything.** The Dependency Detective and Risk Preview answer "what could break?" up front, and the proposal review shows the same risk assessment.
4. **The developer controls every step.** A cleanup goes from proposal to file-level review, explicit approval, a confirmed PR and an impact report. Excluded files never reach the PR. Nothing is merged, deleted or archived automatically.

## The Safety Gate (FlagJanitor's signature decision)

At the top of the dashboard, three **real** findings sit side by side, one per decision:

| Decision | Meaning | Demo data | Backend fixture (Person A's real engine) |
|---|---|---|---|
| **Can proceed to human review** | Nothing blocks a cleanup. It still goes to a proposal you review, approve and confirm. | `legacy_search_v1` | `checkout_v2` |
| **Cleanup withheld** | A concrete reason stops it. No proposal or PR can be started. | `maintenance_mode`: "used in request middleware" although disabled (its demo signal) | `invoice_v2`: "The Legacy billing segment has its own rule in Production" (backend blocker, citing E2 and W1) |
| **Needs investigation** | Too little or conflicting evidence. Never forced into a cleanup. | `experiment_pricing_ab`: runtime-built keys | `offer_student`: "A possible lookup or code shape needs inspection" (backend blocker) |

Each card shows:
- the classification
- the same risk level as the finding's Risk preview
- references (definite and possible)
- evidence counts for, against and missing, with the strongest item of each
- the reason quoted from its source (backend blocker, scanner signal, evidence or risk preview)
- one next step: Dependency Detective, why it's withheld, or what's missing

**How the flags are chosen:** each card shows a real finding from the latest scan, picked by its actual classification. The decision uses exactly the rule the finding page uses: the backend's `proposal_available` when present, otherwise "potentially stale". The finding page shows the same decision as a chip, and unit tests check that the gate, the finding page and the Risk preview agree for every flag in both datasets.

In demo mode `invoice_v2` doesn't exist and in fixture mode `legacy_search_v1` doesn't, so nothing is borrowed across modes. Decisions in fixture mode come from Person A's deterministic policy, not an AI model, and the card footer says so.

## Signature features

| Feature | What it does | Honesty guarantees |
|---|---|---|
| **Dependency Detective** | Interactive graph: flag → files → functions/components (or lines). Click for details and source snippets; search, zoom, pan, fit, collapse. List view on mobile and for large graphs. | Labelled a *direct-reference map*. Draws only references the scanner returned. Says "Showing X of Y" when details are truncated. Never draws indirect callers. |
| **Evidence Intelligence** | Supporting / contradicting / missing evidence, neutral context, the backend's explanation, and a "what to inspect next" checklist. | Each item cites its source. Scanner facts and AI-written text are visually separate. The checklist is rule-based, not AI. No score. |
| **"What could break?" Risk Preview** | Per-factor bands (files, references, conditions, tests, server-side code, runtime-built keys, scan completeness, backend rating) with reasons, plus areas for manual review. A compact version sits next to "Generate cleanup proposal". | Coarse bands only. Unknown inputs are **Unknown**. "Low risk is not the same as safe to remove." |
| **Cleanup Impact Report** | Proposed → approved → PR created → merged. Files included and excluded, references addressed and remaining, tests, remaining risks, limitations. Copy as Markdown or download a `.md` file. | "Merged" only if the backend reports it. No invented times. Demo reports say so in the Markdown. |
| **Lifecycle Timeline** | The flag's history from Flagsmith, the scan and the activity log. | Only real timestamps. Missing history (enable/disable changes, merge status) is listed as a gap. |

### The signature features on real backend data

Checked against Person A's real backend on its offline fixture (`tests/e2e/backend.live.mjs`). Demo mode adds richer sample data where the backend has none.

| Feature | Real backend data it uses | Demo-only extras |
|---|---|---|
| **Dependency Detective** | File, line, column, SDK call, evidence ID, patchability, runtime-built keys. A reference node reads e.g. "line 4 · runtime key · R1", and selecting it shows the backend blocker it causes. | Function/component names (the backend doesn't report them, so live mode shows a line-level map and says so) |
| **Evidence Intelligence** | Owner retirement marker, blockers citing evidence IDs, per-environment state, the grounded brief with its true mode, scanner limitations, uninspected file count | Evaluation-window evidence (the backend reads no evaluation data, so it's shown as missing) |
| **Risk Preview** | References (definite and possible), conditions proven by the patcher, runtime keys, coverage gaps, the backend's own risk including `unknown`. The same assessment appears on the proposal review. | Test and server-path heuristics have more to work with in the larger demo repository |
| **Impact Report** | Real proposal, diff, included and excluded files, approval, PR state. Merged only if GitHub reports it. | A created PR (the fixture can't be a PR base; a live PR needs credentials and your approval) |
| **Lifecycle Timeline** | Scan completion; the backend's own inspection, withheld-cleanup and recheck events; human approval and PR events | Flag creation and evaluation dates (the backend doesn't read them, so they're listed as gaps) |

## Technical architecture

```text
Browser UI (Next.js 16, React 19, TypeScript strict; no UI/graph/diff libraries)
   │  typed calls only (FlagJanitorApi): demo client, or /api on the same origin
   ▼
Dashboard server (Person B): src/app/api + src/server
   ├─ Person A client (Bearer token, server-to-server) + type mapping
   ├─ human review, approvals, activity trail
   └─ GitHub pull requests for approved files
   ▼
Person A's backend (person-a-backend, Node): TypeScript-AST scanner · Flagsmith adapter
   · decision policy · grounded brief (optional model) · proposals · revalidation
```

- The five signature features are pure, unit-tested functions over the finding data. Person A's richer data (evidence IDs, blockers, environments, branch comparison) makes them more precise.
- The browser never sees a token or calls Person A's backend directly; the backend refuses browser-origin requests by design.

## Scanner and Flagsmith integration (Person A)

- **Scanner:** parses JavaScript/TypeScript with the TypeScript compiler and resolves the real Flagsmith SDK import.
  - It reports `hasFeature`/`getValue` reads with file, line, column and an evidence ID.
  - Runtime-built keys (`offer_${region}`) become *possible* references.
  - Other languages are searched as text, and coverage gaps are reported.
  - It does **not** return source lines or function names, so the Dependency Detective shows a line-level map and says so.
- **Flagsmith:** per-environment defaults, segment rules, identity overrides and prerequisites, read-only. **No evaluation history or creation dates**: the UI shows them as unknown, never as "not evaluated".
- **Decision policy:** a cleanup is offered only when there is an owner retirement marker or lifecycle stage, defaults agree in every environment, no audience rule, override or prerequisite exists, and every source site is patchable. Otherwise `blockers` explain why, citing evidence.
- **GitHub:** Person A reads repositories. **Person B** writes: a branch from the reviewed base commit, one commit with only the approved bytes (blob IDs checked), and a pull request. It never merges and never writes to the default branch.

## AI explanation workflow

1. Person A's agent may ask a model to *choose* which evidence IDs to cite and which review checks to list, from a closed vocabulary. Every sentence shown is quoted from evidence records; the model writes no text and no code.
2. The plan must cite existing evidence and match the deterministic edit policy exactly. Otherwise the backend falls back to a **deterministic** brief and says so.
3. The UI shows the true mode: **"Deterministic · no model used"** or **"Model-selected citations · grounded"**. The fixture runs without a model, so it shows "Deterministic".
4. The diff comes from the backend's deterministic patcher and is syntax-checked. The developer reviews it file by file and must approve explicitly.

## Safety model

- No automatic deletion, archive, commit, merge or repository change. Proposed code is displayed, never executed.
- A PR needs an **approved** proposal plus a final confirmation, and contains **only** the approved files. Rejected, pending and revision-requested proposals can't create PRs.
- No "safe to delete" claims anywhere. Disabled state and low evaluations are **weak** signals.
- Inconclusive findings can't be cleaned up.
- Secrets stay server-side; links render only for http(s) URLs.

## Dependency Detective: what to click

- **Select a node:** the path from the flag lights up and the rest dims. Selecting a file highlights its functions or lines.
- **Detail panel:** file, function (if known), lines, reference type, usage, the source lines (demo) or the backend's evidence (ID, SDK call, column, patchable or not).
- **"Why it matters":** in plain language, tied to the Risk preview. For example: server-side code is rated High, and a condition means one branch is deleted.
- **Backend blockers:** a red "!" marks a reference that a backend blocker cites, and the panel quotes the blocker.
- **Controls:** search, zoom in/out, mouse-wheel zoom, drag to pan, fit, reset, collapse/expand files, list view. Phones and very large graphs use the list view.
- **Honest limits:** labelled a *direct-reference map*. With Person A's data there are no function names, so it shows lines and says so.

## Guided tour

**Take the guided tour** on the dashboard opens a docked bar above the page (it never covers what it points at). Seven steps on the real screens:
1. Understand
2. Investigate (Detective)
3. Evidence
4. Risk
5. Review the cleanup
6. Stay in control
7. Measure impact

Controls: **Next** (moves to the step's screen), **Previous**, **Skip tour**, **Exit**, minimise, and a progress bar. Each step is labelled *Explanatory* or *Try it*.

The tour **only navigates**. It never generates, approves or creates anything, never resets demo data, and doesn't switch modes. In backend-fixture mode it follows Person A's real candidate (`checkout_v2`) and says "Backend data". The state lives in session storage only. Tests check that finishing the tour leaves the demo data unchanged.

## How to make FlagJanitor memorable to judges

1. **Open on the Safety Gate, not a list.** Three cards answer "when should a cleanup go ahead, stop, or wait?" in one glance. Read the withheld card's reason aloud: it's quoted, not generated.
2. **Make the graph the "aha".** Click `route.ts`, then `GET`. The path lights up, and the panel says *why* it matters: server-side code, a condition, rated High.
3. **Say what it doesn't know.** Point at the **Missing** column and at a **Unknown** risk. Honesty about gaps is the differentiator.
4. **Show restraint.** On a withheld flag there is no Generate button. On `offer_student` the reference itself carries the "!" for the blocker it causes.
5. **Land the control story.** Exclude a file, approve 3 of 4, and confirm a PR listing exactly those files. Then: "created is not merged".
6. **If there's a minute left:** switch to Person A's real engine (`npm run dev:integrated`) and show `invoice_v2`'s Legacy-billing branch comparison: *who* would notice the cleanup.

## Demo script (3–4 minutes)

**Setup:** `npm run dev` (demo mode is the default), open <http://localhost:3000>, click **Reset demo data**, window at 1440 px.

> Every flag in this script is **demo data**, labelled so in the banner and badges: `legacy_search_v1`, `beta_reviews_api`, `experiment_pricing_ab` and `new_checkout_flow` are sample scenarios, not a real repository. Say so once at the start.

### Opening: the problem (≈30 s)

1. *Dashboard.* "Feature flags are easy to add and risky to remove. Is this one dead, or someone's incident fallback? A flag dashboard can't tell you."
   - **Safety Gate:** "Three real decisions. `legacy_search_v1` can go to review. `maintenance_mode` is disabled but used in request middleware, so cleanup is withheld. `experiment_pricing_ab` uses runtime-built keys, so there isn't enough evidence to decide."
   - Optional: **Take the guided tour** and use *Next* to move through the same screens.
   - Point at the strip: **Understand → Investigate → Review → Assess → Prepare a PR you approve.**
   - "This is sample data, as the banner says: ten flags, sorted into likely active, potentially stale and inconclusive."
2. On the candidate card, click **Investigate in Dependency Detective** (or open Findings → Potentially stale → `legacy_search_v1`). "Disabled for 147 days. Most tools would offer a delete button here."

### Investigation: the technical differentiator (≈60 s)

3. Click **Open Dependency Detective**. "This is a *direct-reference map*, built only from what the scanner found: four files, nine references, six functions. It never invents indirect callers."
4. Click **`route.ts` → `GET`**. The path lights up. "It's read in a server API route. Here are the exact lines, and *why it matters*: server-side code and a condition, both rated in the Risk preview." Type `legacy` in search, then click **Reset graph**.

### Intelligence: why it matters (≈60 s)

5. **Evidence** tab:
   - **Supporting:** disabled for 147 days; it guards a superseded code path.
   - **Contradicting:** still referenced in code; evaluated today.
   - **Missing:** the scan was incomplete, `src/generated/` and `vendor/` weren't scanned.
   - "The explanation at the bottom is labelled and kept apart from the facts. The checklist beside it is fixed rules, not AI."
6. **Risk preview** tab: "What could break? **High**: a server route, conditional branches, an incomplete scan, no tests. Anything we couldn't establish says *Unknown*, never *Low*."

### Action: developer control (≈45 s)

7. **Overview → Generate cleanup proposal.** The proposal review shows the **same** risk preview ("High"), so the two pages never disagree.
8. Scroll one GitHub-style diff. "Nothing is applied. This is a proposal."
9. Untick **`SearchBox.tsx`**, click **Approve proposal**, confirm "Approve 3 files".
10. **Create pull request**, then confirm the dialog listing exactly three files. "In demo mode the PR link points at a reserved example domain. Nothing goes to GitHub."

### Outcome: impact (≈30 s)

11. **View impact report**:
    - proposed ✓, approved ✓, PR created ✓, **merged: not reached**, because GitHub hasn't said so
    - 7 of 9 references addressed; the two in the excluded file remain, so the flag can't be archived yet
    - **Copy Markdown** for the team
12. **Activity**: every step is logged with who did it.
    - Close: "FlagJanitor doesn't delete flags. It gives the developer the dependencies, the evidence, the blast radius and a reviewable PR, and keeps them in charge."

**Edge cases if asked (demo data):**

| Flag | What to show |
|---|---|
| `beta_reviews_api` | **Zero references.** The Detective explains the empty map. Risk is **Unknown**, not Low, because usage elsewhere (other services, runtime keys, config) can't be ruled out. |
| `experiment_pricing_ab` | **Inconclusive.** Runtime-built keys and missing evidence; no cleanup button, and the reason is given. |
| `new_checkout_flow` | **Incomplete coverage.** "Showing 3 of 14 reported references". What you can't see is flagged, not hidden. |

## Technical explanation (for the Q&A)

| How… | Answer |
|---|---|
| **…is the repository scanned?** | Person A's scanner parses JavaScript/TypeScript with the TypeScript compiler and resolves the real Flagsmith SDK import. `hasFeature`/`getValue` reads with a literal key are **definite** references (file, line, column, evidence ID). Runtime-built keys and bare string mentions are **possible** references. Other languages are searched as text. Parse errors, unsupported SDK shapes and uninspected file types are reported as coverage gaps. |
| **…is Flagsmith read?** | Read-only, through the Flagsmith Management API: project, environments, and per-environment flag state, segment rules, identity overrides and prerequisites. Evaluation history and creation dates are **not** read, so the UI shows them as unknown. |
| **…is evidence classified?** | A deterministic policy (no model). A cleanup is offered only when there is a retirement signal, every environment's default agrees, no segment rule, identity override or prerequisite exists, coverage has no gaps, and every source site can be patched. Otherwise each **blocker** is reported with the evidence IDs it cites. FlagJanitor sorts that evidence into supporting, contradicting and missing; it computes no score. |
| **…are AI explanations grounded?** | A model (optional) may only choose which existing evidence IDs to cite and which review checks to list, from a fixed vocabulary. Every sentence shown is quoted from evidence records. If the model cites anything that doesn't exist, changes the action, or proposes a different edit, the backend falls back to a deterministic brief and says so. The UI shows the real mode; the fixture runs without a model. |
| **…is risk assessed?** | Coarse bands (Low, Medium, High, Unknown) per factor: files, references (definite and possible), conditions, tests, server-side paths, runtime-built keys, scan coverage, and the backend's own rating. Missing data is **Unknown**, never Low, and the overall is the highest band. The same assessment appears on the finding, the Safety Gate and the proposal review. |
| **…are proposals generated?** | Person A's patcher keeps the branch that matches the agreed default and removes the flag check (if/else or ternary only, no hoisting or comment hazards), then re-parses the result. The proposal is bound to the base commit, the evidence digest and Git blob IDs. |
| **…are GitHub PRs created?** | Only after: an explicit approval of specific files, a final confirmation dialog, and a backend recheck that code and Flagsmith haven't changed. Then the dashboard **server** verifies the file blobs on GitHub, creates one commit with only the approved bytes on a new `flagjanitor/…` branch, and opens the PR. It never writes the default branch and never merges. (Tested against a fake GitHub only; a real PR needs credentials and your approval.) |

## Likely judge questions

**"How accurate is the scanner?"** On a controlled test repository it found 7/7 known references with 0 false positives, kept a look-alike key separate and ignored comments (`node tests/fixtures/score-person-a.mjs`). It's conservative: references through app wrappers are reported as unresolved mentions, which **block** a cleanup rather than enable one. We found and fixed one false positive (substring matching in non-TypeScript files). It hasn't been measured on a large real repository.

**"What about code the scan can't see?"** It's listed as **missing evidence**, never as "no references": unscanned paths, uninspected file types, runtime-built keys, other repositories. `beta_reviews_api` (zero references) is rated Unknown, not Low, and `new_checkout_flow` says "Showing 3 of 14 reported references".

**"How do you stop the AI hallucinating?"** The model can't write prose or code. It can only pick from existing evidence IDs and a fixed list of checks, and the backend validates the plan against the deterministic policy. Anything ungrounded falls back to a labelled deterministic brief.

**"Is it safe?"** Nothing is deleted, archived, committed or merged automatically, and proposed code is never executed. Only approved files can enter a PR (the browser's request contains no file list). Pending and rejected proposals can't create PRs, duplicates are refused, and tokens never reach the browser. All of this is covered by automated tests.

**"Does the GitHub integration work?"** The PR path is implemented and tested against a fake GitHub API (branch, single commit, blob checks, duplicate handling, 401/403/429). It has **not** been run against real GitHub, because no credentials were configured. One supervised test on a dedicated test repository is the next step.

**"Does the Flagsmith integration work?"** Person A's adapter is implemented and has its own tests against a fake Flagsmith API. The demo uses a built-in fixture; a real project needs a management token.

**"What are the limitations?"**
- No evaluation history or function names from the backend.
- Reviewers aren't signed in.
- Review state is kept in memory.
- Only a direct-reference map, with no indirect callers.

**"What's next?"**
- Flagsmith usage and evaluation data as evidence
- signed-in reviewers and persistent review history
- function-level references from the scanner
- PR merge status from GitHub
- a supervised real-repository pilot

## Mock versus real capabilities

### Integration readiness audit (updated after integrating Person A's backend)

| Integration | Implemented | Tested against the real service | Verified how | Remaining work |
|---|---|---|---|---|
| Dashboard ↔ backend auth | Bearer token, server-to-server; backend refuses browser origins | n/a (both local) | **Real backend over HTTP**: right, wrong and missing token, browser origin | Signed-in reviewers (no login exists) |
| GitHub authentication | Backend: read token (optional). Dashboard: `GITHUB_WRITE_TOKEN` | **No** | Fake Git Data API (401, 403, rate limit) | Real token test |
| GitHub repository access | Backend reads a GitHub repo or local checkout at a pinned commit | **No** | Backend's own unit tests (fake fetch) | Real repository test |
| Repository scanning | Backend AST scanner + text-only search | Local test repositories only | **Real backend scanner**: fixture locations match the source; controlled repository scored 7/7 found, 0 false positives; one false positive found and fixed | Run on a real repository |
| Flagsmith authentication | Backend Management API key | **No** | Backend's own tests | Real project test |
| Flagsmith project / environments | Backend reads project and environments; a missing environment blocks the scan | **No** | Fixture records; backend tests | Real project test |
| Feature flag retrieval | Per-environment state, segment rules, overrides, prerequisites | **No** (fixture records only) | **Real backend** on fixture | Real project test |
| Evaluation / history | **Not provided** by the backend | n/a | UI shows unknown, never zero | A history or evaluations source |
| AI explanation | Grounded brief; model optional; deterministic fallback, labelled | **No model configured** | Deterministic path via the real backend; model path via Person A's tests | Set a model key and recheck the badge |
| Proposal generation | Backend deterministic patcher, syntax-checked | Fixture only | **Real backend**: `checkout_v2` diff matches Person A's acceptance check; `invoice_v2` refused | Real repository |
| PR creation | Dashboard server: branch, one commit, PR, dedupe, revalidation | **No (needs your approval)** | Fake Git Data API, 13 checks | One supervised test on a test repository |
| Activity persistence | Backend scan events + dashboard human events, in memory | n/a | **Real backend** | Persistent storage (restarts clear history) |

Terms: **Real backend** = Person A's actual server and code, run locally. **Fake** = an in-memory test double. Nothing here was tested against github.com, flagsmith.com or a model provider.

### What requires credentials

Flagsmith Management token and project ID, a repository mapping, an optional model key (all in `person-a-backend/.env`), plus `GITHUB_WRITE_TOKEN` on the dashboard server for opening PRs. See "Configuring credentials" in the README.

### Real PR test (not run; needs your explicit approval)

It needs a **dedicated test repository**, a Flagsmith project with a flag marked `[cleanup:on]` or `[cleanup:off]` in its description, the backend configured for live mode, and `GITHUB_WRITE_TOKEN` scoped to that repository only. The test would:
1. Scan it.
2. Generate a proposal for the marked flag.
3. Approve it.
4. Create the PR.

What happens externally, all done by the **dashboard server** (Person A's backend only reads):
- Read-only checks of the base commit and branch.
- Git blobs, one tree and **one commit** created in that repository.
- **One new branch** `flagjanitor/<flag>-<id>`.
- **One pull request** containing only the approved files.

Nothing is merged, the default branch isn't written, and no flag is changed in Flagsmith. Cleaning up afterwards means closing the PR and deleting the branch by hand.

### Before the demo (your checklist)

- [ ] `npm install` once. If you'll show the real-engine segment, also run `npm run backend:install`.
- [ ] Start with `npm run dev` and **no** `.env.local`, so demo mode is the default. Window at 1440 px, browser zoom 100%.
- [ ] Open <http://localhost:3000>, click **Reset demo data** in the banner and confirm. This clears earlier demo proposals and PRs.
- [ ] Click through `legacy_search_v1` once so the first page loads are warm (the dev server compiles on first visit).
- [ ] If a page keeps reloading itself, stop the server, delete `.next`, and start again.
- [ ] Optional rehearsal: `node tests/e2e/judge-demo.e2e.mjs` runs the whole script automatically (about 1 minute; needs Chrome).
- [ ] Don't claim real GitHub, Flagsmith or AI-model results: none were tested without credentials.

### Optional segment: the real engine (≈1 min, backend fixture)

Run `npm run dev:integrated` instead (a separate session; it replaces demo mode). The top bar says **Backend fixture**.
1. **Run scan:** Person A's real scanner reads its sample shop. Five flags, one cleanup candidate.
2. Open **invoice_v2**: "Why a cleanup is withheld: the Legacy billing segment has its own rule in Production." The branch comparison shows *who would notice*: Legacy billing would change from "Request an invoice" to "Download PDF".
3. Open **checkout_v2**, then **Generate cleanup proposal**: a 5-line if/else collapses into one return. The badge says "Deterministic · no model used", and the approval is bound to the exact bytes and evidence digest.
4. **Approve**, then **Create pull request**: the text is prepared, but opening is refused because the fixture is not a GitHub commit. That's the honest limit without credentials.

## Known limitations

- The graph shows **direct** references only. Indirect callers, other services and other repositories aren't analysed, and the UI says so.
- Test-file and server-file detection are **path heuristics**, labelled as such, until the scanner reports `context`.
- Flag enable/disable history and PR merge status aren't available from the API, so the timeline and impact report state them as gaps (contract questions 28–29).
- The Feature Flags inventory page needs an endpoint that doesn't exist yet.
- Demo data lives in the browser's local storage; **Reset demo data** restores it.
- Person A's scanner was scored on two local repositories, not on a real project:
  - its own fixture, where every location matched the source
  - the controlled repository `tests/fixtures/scanner-repo`: **7/7 required references, 0 false positives**, look-alike key separated, comments ignored, runtime-built SDK key reported as possible (`node tests/fixtures/score-person-a.mjs`)
- Known scanner limits:
  - Calls through app wrappers (`flags.isEnabled("…")`) are seen only as unresolved mentions; runtime-built keys passed through wrappers are not seen at all.
  - YAML, JSON and Markdown files are not inspected (the dashboard states the count).
  - One false positive was found and fixed: substring matches in text-only files.
- The model path of the explanation was not exercised (no model key).
- The reviewer is not signed in: approvals are recorded as "Dashboard reviewer (local session, not signed in)".
- Dashboard review state lives in server memory, as does the backend's (scans expire after one hour). Restarting clears it.
- Person A's backend has no revision endpoint, so "Request revision" is hidden in fixture and live mode.
