# FlagJanitor

**Which customer would notice if we removed this flag tomorrow?** FlagJanitor compares Flagsmith configuration with a particular Git commit. It locates a flag check, shows what each configured branch would do, and can draft a patch for a developer to review.

This package contains Person A’s backend for the WeMakeDevs AI Agents and Feature Flags track. It runs independently of the dashboard. The [integration contract](docs/PERSON_B_HANDOFF.md) covers the approval and GitHub handoff.

## Run it in two minutes

Install Node.js 22.9 or later. From this folder run:

```sh
npm ci
npm run demo
npm test
```

The demo starts a local HTTP service, parses three TypeScript files and checks one HTML file for flag mentions against an explicitly labelled configuration fixture, requests a blocked proposal, generates a qualifying proposal, rechecks its evidence, and prints the audit trail. No signup is needed. To leave the API running for the dashboard, use `npm start`. It listens on `http://127.0.0.1:4317`. Each scan request completes synchronously.

| Flag in the offline demo | What the agent finds | Result |
| --- | --- | --- |
| `invoice_v2` | Staging and Production default to ON. Production’s **Legacy billing** rule sets it OFF. Folding the check to ON would change the configured invoice label from **Request an invoice** to **Download PDF**. | Likely active. Preview blocked. |
| `checkout_v2` | Retirement marker, matching ON defaults, no reported overrides or prerequisites, one statically identifiable JS SDK check. | Potentially stale. One reviewable diff. |
| `express_shipping` | Staging is ON, Production is OFF. | Likely active. Preview blocked. |
| `offer_student` | A template string builds `offer_${region}`. It could evaluate this key. | Inconclusive. |
| `winter_banner` | Disabled defaults and zero recognized reads. | Inconclusive. |

## Connect the real project

1. In Flagsmith, create or select the project. Create the flags and environments in the table above if you want the same demo. Use **standard flags with no remote-config value**. In the descriptions of `checkout_v2` and `invoice_v2`, include the literal marker `[cleanup:on]`. Enable both flags in both environments. Add a segment named **Legacy billing** in Production with an **OFF** override on `invoice_v2`. Segment membership can be illustrative. FlagJanitor reads the configured rule.
2. Obtain an organization Management API key with read access to the project, environments, feature states, segments, identities/override counts and dependencies. Record the numeric project ID and the expected environment IDs. The backend uses `Authorization: Api-Key …` and GET requests. Use the same API version prefix when pointing to a self-hosted instance.
3. Use a Git repository containing the demo source. For a disposable local checkout using this package, run the commands below from the package root. For GitHub, use a repository your team controls, with `fixtures/shop/src/` copied into its `src/` directory and committed. A public repo works without a GitHub token. For a private repo, supply a repository-scoped read token.
4. Copy `.env.example` to `.env`. Set `FLAGSMITH_MANAGEMENT_TOKEN`, `FLAGSMITH_PROJECT_ID`, `FLAGSMITH_EXPECT_ENV_IDS`, `FLAGJANITOR_API_TOKEN` and `FLAGJANITOR_REPOS`. Use a randomly generated bearer token for Person B’s server. The repository alias and Git ref come from this server-side configuration.
5. For model-planned reviews, set `OPENAI_API_KEY` and optionally `FLAGJANITOR_MODEL`. An OpenAI-compatible local model can instead supply `FLAGJANITOR_MODEL_BASE` and `FLAGJANITOR_MODEL`. It must accept chat completions with JSON response format. Use `npm run demo -- --model` to exercise the real model on the fixture before connecting Flagsmith or GitHub. Inspection and proposal requests send flag keys and curated evidence, including segment names and source locations, to the configured model. It receives no repository file bodies or service tokens.
6. Run `npm run demo -- --live shop` for the terminal walkthrough, or `npm start` for the dashboard. The live run reads your actual configuration. If permission, upstream version or data shape leaves a prerequisite or override inventory unknown, the finding explains the gap and withholds the diff.

Local checkout for step 3 (uses a new directory):

```sh
sample_dir="$(mktemp -d)"
cp -R fixtures/shop/src "$sample_dir/src"
git -C "$sample_dir" init -q
git -C "$sample_dir" add src
git -C "$sample_dir" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'Add demo flag checks'
echo "$sample_dir"
```

Example `.env` mapping using the printed absolute path:

```dotenv
FLAGJANITOR_REPOS=[{"id":"shop","path":"/paste/the/printed/directory","ref":"HEAD","root":"src"}]
```

For a GitHub-connected repo, replace the mapping above with:

```dotenv
FLAGJANITOR_REPOS=[{"id":"shop","github":"YOUR_TEAM/YOUR_REPO","ref":"main","root":"src"}]
```

## How the decision works

1. **List flags.** The Management API supplies project features for each visible environment, including defaults and override counts. For Edge projects, a missing identity count triggers a separate read. Per-flag prerequisites are checked. Segment metadata is joined to override states by the feature-segment ID so a finding can cite a named exception. If Flagsmith returns only a segment ID, the backend consults the project segment list and can show the numeric ID when the list is unavailable.
2. **Scan a revision.** Local Git or the GitHub API supplies the tree at one commit. Each blob is verified against its Git object ID. The TypeScript compiler parses supported JS/TS/JSX/TSX source and resolves the SDK import binding. It records exact file, line and column. A text match on an unrelated object cannot authorize an edit.
3. **Find contradictory evidence.** A preview requires a standard flag with a retirement signal, agreement across visible environments, complete applicable inventories, and a supported reference at every recognized site. Native `stale` and `to_remove` lifecycle signals can qualify alongside the other evidence. An explicit description marker can supply the owner’s retained branch (`[cleanup:on]` or `[cleanup:off]`). A Boolean default, inactivity or zero references alone cannot qualify.
4. **Build a review plan.** The optional model chooses supporting evidence, review checks and an edit plan with a retained branch and exact site IDs. The server validates these against the deterministic findings, then compiles the plan into edits. Free-form model code never enters the patch. Each brief exposes its source as `llm_grounded` or `deterministic`. A malformed or unavailable model visibly falls back to the deterministic planner.
5. **Preview and recheck.** A narrow transform keeps the selected ternary expression or braced if/else branch, preserves scope and precedence, reparses the result and returns before/after Git blob IDs, the proposed content and a unified diff. Before the PR workflow, revalidation checks the current ref and fresh flag configuration. The proposal ID binds the base revision, evidence and changed blobs.

```mermaid
flowchart TD
  FS["Flagsmith Management API"] --> A["Configuration evidence"]
  G["Git commit"] --> S["Source references"]
  A --> D{"Evidence supports cleanup?"}
  S --> D
  D -->|No| W["Cited blocker"]
  D -->|Yes| P["Cited plan and review diff"]
  P --> H["Person B: human review"]
  H --> V{"Recheck code and flag"}
  V -->|Changed| W
  V -->|Current| PR["Person B: create PR"]
```

## Explain it to the judges

Start with **invoice_v2**. Ask which label a legacy billing customer is configured to see. Show both ON defaults, the OFF segment rule and the exact two source expressions. Have the agent attempt a cleanup so judges can see its reason for stopping. Next show **checkout_v2** and how five lines of branching simplify to one return statement. Show the base commit and the model’s cited plan. Let your teammate take over for human approval and the PR. For a second take, change a rule in your own demo project after generating a proposal. Revalidation returns HTTP 409.

The API reports actual elapsed scan time, files inspected and qualified proposals. To make a time-saved claim, time a manual inspection of the same flags and compare it with the integrated workflow. The branch comparison describes configured alternatives. No traffic or affected-user count is estimated.

## Boundaries of this build

- Supported patch form: a default import from `flagsmith` or `@flagsmith/flagsmith` and a one-argument literal `hasFeature` call used as the direct condition of a ternary or an `if/else` with both arms in braces. Both default import spellings work, including `import { default as client }`. Blocks with function-scoped declarations or directives stay under manual review. SDK value reads, unresolved literals, possible dynamic key uses, wrappers detected as escaped bindings, overlapping edits and parse failures withhold a patch. A lexical prefix narrows dynamic key matches.
- Source coverage is the configured root, supported files and patterns. Dependency folders, generated folders, declarations, data files and docs are excluded. Other recognized source languages (including HTML, Vue and Python) are checked as text. A literal mention holds the corresponding flag for review. Unresolved SDK lookups, unreadable source and links can block the whole scan. An unrelated HTML page is recorded under `coverage.text_only_files`. Other repositories, obscure SDK wrappers, metadata-driven lookup, SDK initialization/fallback behaviour and deployed revisions still require human review. Removing a lookup can change evaluation telemetry. Run the target application’s tests as part of review.
- Configuration is a snapshot of the visible project. Set expected environment IDs to detect missing access. A named segment rule supplies a configured example. Priority, effective identity membership and traffic are outside this branch comparison.
- Local, single-team process. Scans expire after an hour or when evicted from the 12-scan cache. Use one service instance for the demo. API and model credentials belong in the server environment. The in-process event trail covers Person A actions; Person B records approvals and PRs in their application.
- Tests cover actual local HTTP and Git, mocked Management API and model replies, a changed-evidence rejection, diff application, runtime branch equivalence on authored fixtures, and fail-closed cases. A live Flagsmith tenant and real model require your team’s configuration.

## Source map

| File | Responsibility |
| --- | --- |
| `src/flagsmith.mjs` | Management API access and environment/override normalization |
| `src/repository.mjs` | Pinned Git checkout or GitHub tree and blob reads |
| `src/scanner.mjs` | Import binding, SDK pattern detection and source coordinates |
| `src/decision.mjs` | Classification, evidence IDs and branch comparisons |
| `src/agent.mjs` | Grounded review plans and deterministic patch compiler |
| `src/service.mjs`, `src/server.mjs` | API orchestration, revalidation, events and HTTP routes |
| `docs/PERSON_B_HANDOFF.md` | Integration contract with failure and approval semantics |

## References

- [WeMakeDevs track and scorecard](https://www.wemakedevs.org/hackathons/flagsmith)
- [Flagsmith Code References](https://www.flagsmith.com/blog/code-references-announcement)
- [Management API](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview/management-api) and [API key authentication](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview/management-api/authentication)
- [Segment rules and evaluation precedence](https://docs.flagsmith.com/flagsmith-concepts/segments) and [flag dependencies](https://docs.flagsmith.com/managing-flags/flag-dependencies)
- [Upstream CLI’s Management API request shapes](https://github.com/Flagsmith/flagsmith-cli/blob/main/internal/api/client.go)
