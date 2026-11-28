# FlagJanitor – Demo Guide

## What FlagJanitor does

Feature flags pile up. Once a rollout is finished, the flag and its `if (flag)` branches often stay in the code for months, because nobody is sure it is safe to remove them.

FlagJanitor looks at a GitHub repository and its Flagsmith project together. It finds where each flag is used in code, sorts the flags into **likely active**, **potentially stale** and **inconclusive**, and shows the evidence behind each call. For a potentially stale flag it can draft a cleanup: a code change you review file by file, approve, and open as a pull request.

The developer stays in control at every step:
- Nothing changes until you approve it.
- Approval is not the same as opening a PR.
- FlagJanitor never merges a PR.
- FlagJanitor never deletes or archives a flag.
- It never says a flag is "safe to delete".

## Before you start

```bash
cd flagjanitor
npm install
npm run dev
```

Open **http://localhost:3000**.

Use **demo mode**, which is the default (no `.env.local` needed). A yellow **Demo mode** banner shows at the top of every page. All data is sample data, and nothing is sent to GitHub or Flagsmith.

**Right before the demo:** click **Reset demo data** in the banner. That gives you a clean start: one completed scan, 10 flags and no proposals yet. Demo data is kept in the browser, so it survives reloads and new tabs until you reset it.

## The sample project

- Repository: `demo-org/storefront-web` (fictional)
- Flagsmith: `Storefront (demo)` · Production

| Flag | Classification | Why it is useful in the demo |
|---|---|---|
| `legacy_search_v1` | Potentially stale, **high risk** | **Main demo flag.** A 4-file proposal, including a deleted file, written as unified diffs. Disabled in Flagsmith, but the page explains why that alone doesn't prove anything. |
| `promo_free_shipping_q3` | Potentially stale, low risk | Its proposal includes a file supplied as **before/after contents**, so you can show both diff formats. |
| `holiday_banner_2025` | Potentially stale, low risk | Short 2-file proposal. Good for showing **reject**. |
| `onboarding_tooltips_v2` | Potentially stale | The backend can't produce a proposal for it, so it shows an honest **error with Retry**. |
| `experiment_pricing_ab` | **Inconclusive** | The flag key is built at runtime (`experiment_${name}_ab`), so the scanner can't be sure. No cleanup is offered. |
| `beta_reviews_api` | **Inconclusive** | No references in this repo but recent evaluations, so it's probably used by another service. |
| `maintenance_mode` | **Likely active** | Disabled and rarely "on", but it's a kill switch, so disabled ≠ stale. |
| `new_checkout_flow`, `dark_mode`, `recommendations_widget` | Likely active | Normal in-use flags. |

## Recommended demo (about 6 minutes)

1. **Dashboard:** "One scan, ten flags: four likely active, four potentially stale, two inconclusive." Point at the scan overview bar and the **Flags needing attention** table. Optionally click **Run scan** to show live progress (about 8 seconds).
2. Click the **Potentially stale** card. The Findings page opens already filtered. Show search and sorting briefly.
3. Open **`legacy_search_v1`**. Walk through the evidence:
   - **Why it was classified this way.** Labelled as the analysis backend's explanation, which may be AI-written.
   - **Evidence signals.** Each one marked "points to stale/active" and "strong/weak". "Disabled in Production" is a **weak** signal.
   - **Code references.** File paths and line numbers.
   - **Reading this finding** and **Scanner limitations.** Always shown.
4. Click **Generate cleanup proposal**. On the proposal page:
   - The summary is labelled **AI-generated**. Warnings come from the data: high risk, a deleted file, demo data.
   - Scroll the diffs: red for removed, green for added, line numbers on both sides.
5. **Exclude one file** (untick `src/components/search/SearchBox.tsx`). The counts update.
6. Click **Request revision** and type a note, e.g. "Leave SearchBox untouched". Revision 2 opens without that file. Be honest here: demo mode can't rewrite code, so it only drops the excluded file. The page says so.
7. Click **Approve proposal**. The confirmation lists exactly which files are included, and says approval changes nothing in the repo or Flagsmith and opens no PR.
8. Click **Create pull request**. Show:
   - the files are locked to the approval, and the excluded file is listed separately
   - the editable title and description
   - the read-only base branch
9. Click **Create pull request** again to open the confirmation, then confirm. The success page shows the PR number, branches and files, clearly marked **Demo PR, not created on GitHub**.
10. Open **Activity**. Every step appears newest first: PR created, approval, revision, proposal. Click **Pull requests** or **Proposals** to filter.

### Optional extras
- **Inconclusive:** open `experiment_pricing_ab`. There's no cleanup button, and the page says why.
- **Disabled ≠ stale:** open `maintenance_mode`.
- **Reject:** generate a proposal for `holiday_banner_2025` and reject it with a reason. You return to the finding.
- **Failed generation:** open `onboarding_tooltips_v2` and click Generate. You get a clear error and Retry.
- **Mobile:** narrow the window. The sidebar becomes a menu button.

## Talking points for judges

- **Evidence before action.** Every classification shows its signals, code references and limitations. Weak signals like "disabled" or "no recent evaluations" are labelled weak.
- **Honest uncertainty.** "Inconclusive" is a real category, and inconclusive flags are never offered for cleanup.
- **The developer is in charge.** Every step is a separate, confirmed click: generate, review file by file, approve, create PR. Nothing is merged, and no flag is deleted or archived.
- **Safe by design.** The PR request carries no file list. The backend must build the PR from the stored approval, so the browser can't sneak extra files in. Tokens never reach the frontend, and token-like strings are scrubbed from any message shown.
- **Built to plug into a real backend.** One typed API layer has a mock client and a real HTTP client. Switching is one environment variable.

## What is mocked vs real

| Part | Status |
|---|---|
| UI: dashboard, findings, evidence, proposals, diff viewer, PR flow, activity | Implemented and tested |
| Demo backend (sample data, scans, proposals, PRs) | Mock running in the browser |
| Real HTTP client | Implemented and tested against **local test stubs only** |
| Real Flagsmith, GitHub or AI agent | **Not connected.** The backend is Person A's part and wasn't available. No real scan, proposal or PR has been made. |

## Known limitations

- Choosing a PR base branch isn't supported yet: the repository's default branch is used.
- The Feature Flags page (all Flagsmith flags, not just scanned ones) needs a backend endpoint that doesn't exist yet.
- Revisions in demo mode only drop excluded files. A real backend would regenerate the code.
- The Pull Requests page lists PRs from the activity log, because there's no list endpoint yet.
- The Activity filters apply to the events loaded so far ("Load older events" fetches more).
