# FlagJanitor API Contract

> ## Status (2026-11-28): implemented, on top of Person A's backend
> Person A delivered a backend with its own **HTTP contract v1** (`PERSON_B_HANDOFF.md`, `person-a-backend/`). It differs from this document's draft. Rather than change either side blindly, the dashboard now has a **server layer** (Next.js route handlers under `src/app/api/`, logic in `src/server/`):
> - It implements the endpoints below, the ones the browser's typed client already calls, at the same origin (`/api`).
> - It calls Person A's backend **server-to-server** with the bearer token, as the handoff requires: the backend refuses browser-origin requests.
>
> So this document now describes the **dashboard API**. The [mapping to Person A's v1](#how-each-endpoint-maps-to-person-as-backend-v1) and the [compatibility audit](#compatibility-audit-frontend-expectations-vs-person-as-backend) are below.
>
> Source of truth: `src/types/*` (shapes), `src/server/person-a/types.ts` (Person A's wire format), `src/server/person-a/map.ts` (translation).

**Version:** 1.0 (dashboard API, implemented) · Person A backend contract v1
**Base URL (browser):** `/api` on the dashboard's own origin (default). `NEXT_PUBLIC_FLAGJANITOR_API_URL` is only set for the local test stubs.

## How each endpoint maps to Person A's backend v1

| Dashboard endpoint | Person A v1 call(s) | Dashboard server adds |
|---|---|---|
| `GET /connections` | `GET /v1/connections`, `GET /v1/projects?mode=`, `GET /v1/environments?mode=` | Chooses mode and repository (`FLAGJANITOR_BACKEND_MODE` / `_REPOSITORY`, otherwise live when available, else fixture). Reports `capabilities` and `backend`. A Flagsmith failure becomes `flagsmith.status: "error"` with the backend's message. |
| `POST /scans` | `POST /v1/scans {mode, repository}` (synchronous) | Remembers the latest scan; caches its findings and events so results survive the backend's 1-hour expiry. |
| `GET /scans/latest` | none | 404 until a scan runs from this dashboard. |
| `GET /scans/{id}` | `GET /v1/scans/{id}` | `completedAt` = `started_at` + measured `elapsed_ms`; `dataSource` fixture/live. |
| `GET /scans/{id}/findings` | `GET /v1/scans/{id}/findings` | Summary counts computed from the findings. |
| `GET /findings/{scanId~flagKey}` | `GET /v1/scans/{id}/findings/{key}` | One inspection per finding (it logs an event and may call the model); mapped to `FindingDetail`. |
| `POST /findings/{id}/proposals` | `POST /v1/scans/{id}/findings/{key}/proposal` | Backend refusals (`409 proposal_blocked` with blockers) are passed through. Human review state starts at `pending_review`. Identical bytes keep their review, unless rejected. |
| `GET /proposals/{id}` | none (dashboard state) | |
| `POST /proposals/{id}/decision` | none: approval belongs to Person B's server (handoff) | Validates `includedFiles` (non-empty, part of the proposal); one decision per review; records activity. |
| `POST /proposals/{id}/revision` | **none exists** | `501 revision_unsupported`. The UI hides "Request revision" (`capabilities.proposalRevisions: false`). |
| `POST /proposals/{id}/pull-request` | `POST /v1/scans/{id}/proposals/{pid}/validate`, then GitHub | Refuses the fixture (`409 fixture_revision`), local checkouts (`409 no_github_repository`) and missing write access (`503 github_unconfigured`). Then revalidates with the backend and writes to GitHub. See [Pull requests](#pull-requests-person-bs-side-of-the-handoff). |
| `GET /activity` | `GET /v1/scans/{id}/events` | Merges backend events (actor "FlagJanitor backend") with human events (actor "Dashboard reviewer (local session, not signed in)"), newest first, with cursor pagination. |

### Pull requests (Person B's side of the handoff)

`src/server/github.ts`, using GitHub's Git Data API:
1. Look for an existing branch or PR. The branch name is derived from the proposal ID and the approved files, so retries never open a second PR.
2. Verify each approved file's `before_blob_sha` at `base_revision` and at the current head of the base branch. A mismatch gives `409 stale_proposal`.
3. Create blobs from the reviewed `content` and check that each equals `after_blob_sha` (otherwise `409 content_mismatch`).
4. Create one tree and **one commit** on `base_revision`, then a **new** `flagjanitor/…` branch, then the pull request. The default branch is never written, and nothing is merged.

The PR is recorded only after GitHub returns it. Concurrent requests share one attempt. Credentials: `GITHUB_WRITE_TOKEN`, server-only.

## Compatibility audit: frontend expectations vs Person A's backend

| Area | Frontend expected (draft) | Person A provides | Resolution (which side changed, why) |
|---|---|---|---|
| Transport and auth | Browser calls the backend directly; cookies | Server-only; `Authorization: Bearer`; **403 `server_only` for any `Origin`** | **Person B:** server layer. Person A's rule is the right security model. |
| Paths and casing | `/scans`, camelCase | `/v1/...`, snake_case | **Person B:** `map.ts` translates; the UI keeps one typed model. |
| Scan lifecycle | Async plus polling; `GET /scans/latest` | Synchronous `POST`; no "latest"; 1-hour, 12-scan memory | **Person B:** latest pointer and caches. Scan runner fixed for already-completed scans. Longer browser timeout for scans. |
| Finding identity | Opaque `findingId` | `scan_id` + flag key | **Person B:** `scanId~flagKey`. |
| Cleanup risk | high / medium / low | adds `unknown` | **Person B:** `RiskLevel` type and "Unknown" badge. Mapping to "low" would be dishonest. |
| References | path, line, snippet, (symbol, context) | file, line, **column**, kind, evidence ID, patchable flag; **no snippet, no function name** | **Person B:** `snippet` optional ("source line not returned"). `context: "condition"` only where the backend's patcher proves an if/ternary. Line-level map. |
| Possible references | none | `possible_reference_count`, `possible_dynamic`, `unresolved_literal` | **Person B:** `possibleReferenceCount`; `kind` dynamic/unresolved. Risk engine bug fixed (possible references ignored). |
| Explanation | free-text, "may be AI" | grounded brief: `llm_grounded` or `deterministic`, cited evidence IDs, review checks, fallback note | **Person B:** exact mode badge and cited evidence. Unconditional "AI-generated" labels removed. |
| Proposal gate | `status === potentially_stale` | **`proposal_available`** + `blockers[]` (handoff: the only control) | **Person B:** gate on `proposalAvailable`; show blockers. |
| Branch comparison | none | per-audience what-if (`branch_comparison`) | **Person B:** new card. |
| Environments | one enabled flag | per-environment state, rules, overrides | **Person B:** environments card. A split is shown as a split, not "unknown". |
| Flagsmith history | `lastEvaluatedAt`, `createdAt` | **neither** | **Neither:** shown as unknown, never "never evaluated". Gap documented (question 28). |
| Diff format | unified diff (git-style headers) | jsdiff output (`====` banner, `--- a/x\t`) | **Person B:** parser accepts jsdiff preamble (rendered as "Unparsed" before). |
| Decisions, revisions, PRs, activity writes | backend endpoints | **by design not provided**: approval and GitHub writes belong to Person B | **Person B:** implemented in `src/server`. No revisions: honest 501, button hidden. |
| Scanner, text-only files | n/a | substring matching credited `checkout_v2` with `checkout_v2_beta` | **Person A's code, fixed by Person B** (`person-a-backend/CHANGES_BY_PERSON_B.md`), with regression tests. |

---

---

## General conventions

- JSON request and response bodies; timestamps are ISO-8601 strings in UTC.
- **Errors** use one envelope with a meaningful HTTP status:
  ```json
  { "error": { "code": "not_approved", "message": "Human-readable explanation." } }
  ```
  The frontend shows `message` to the user, so please keep it readable.
- **Auth/credentials:** GitHub and Flagsmith tokens live only on the backend. The frontend never sends or receives them. If the backend uses a session, cookies are sent (`credentials: "include"`), so CORS must allow credentials from the frontend origin.
- **Safety:** no endpoint in this contract deletes or archives a Flagsmith flag or pushes to the default branch. The only write to GitHub is creating a PR branch and pull request (endpoint 10), and only for an approved proposal.

## Endpoints

| # | Method & path | Purpose | Success response |
|---|---|---|---|
| 1 | `GET /connections` | GitHub + Flagsmith connection status | `ConnectionStatus` |
| 2 | `POST /scans` | Start a scan (read-only) | `ScanRun` (status `queued`/`running`) |
| 3 | `GET /scans/{scanId}` | Poll scan status | `ScanRun` |
| 4 | `GET /scans/latest` | Most recent scan | `ScanRun`, or **404** if none yet |
| 5 | `GET /scans/{scanId}/findings` | Findings for a completed scan | `FindingsResponse`; **409** `scan_not_complete` if still running |
| 6 | `GET /findings/{findingId}` | Evidence for one flag | `FindingDetail` |
| 7 | `POST /findings/{findingId}/proposals` | Generate a cleanup proposal (nothing applied) | `CleanupProposal` |
| 8 | `GET /proposals/{proposalId}` | Fetch a proposal | `CleanupProposal` |
| 9a | `POST /proposals/{proposalId}/decision` | Approve or reject | `CleanupProposal` |
| 9b | `POST /proposals/{proposalId}/revision` | Request a revised proposal | the **new** `CleanupProposal` (revision + 1) |
| 10 | `POST /proposals/{proposalId}/pull-request` | Open a PR for an approved proposal | `PullRequestInfo` |
| 11 | `GET /activity?limit=&before=` | Audit log, newest first | `ActivityPage` |

### Request bodies

```ts
// 9a: approve with the subset of files the developer kept, or reject
{ "decision": "approve", "includedFiles": ["src/a.ts", "src/b.ts"] }
{ "decision": "reject", "reason": "Still used by the mobile app" }

// 9b: request revision
{ "note": "Keep the SearchBox placeholder change out", "excludedFiles": ["src/components/search/SearchBox.tsx"] }

// 10: create pull request (title/body edited by the developer).
// Deliberately NO file list: see "Endpoint 10 backend requirements" below.
{ "title": "chore(flags): remove legacy_search_v1", "body": "## Summary\n..." }
```

### Endpoint 10 backend requirements (security: required, not optional)

The frontend only shows the PR button for approved proposals, but **it must not be the only check**. Person A's backend must:

1. **Re-check status server-side:** only a proposal in `approved` status may become a PR. Otherwise respond `409 not_approved`. Pending, rejected and `revision_requested` proposals must all fail.
2. **Build the PR only from the stored approval:** the PR may contain exactly the paths in the proposal's stored `includedFiles` (set by endpoint 9a). The request carries no file list, and any extra request fields must be ignored. Never add files.
3. **Reject empty approvals:** respond `422 no_approved_files` if `includedFiles` is empty or none of its paths are in the proposal.
4. **Be idempotent:** at most one PR per proposal. A repeat call responds `409 already_exists` (the frontend then reloads the proposal and shows the existing PR). An `Idempotency-Key` header would also work.
5. **Never merge:** open the PR only, ideally as a draft (question 6).
6. **Keep credentials server-side:** never include tokens in responses, error messages or activity messages. The UI redacts token-shaped strings as a safety net, which is not a substitute.

The mock client implements rules 1–4 so the UI can be tested. Its validation is **not** a security boundary.

### Expected error codes (suggested)

| Code | Status | When |
|---|---|---|
| `not_found` | 404 | Unknown scan / finding / proposal |
| `scan_not_complete` | 409 | Findings requested before scan finished |
| `not_recommended` | 409 | Proposal requested for a `likely_active` flag |
| `needs_investigation` | 409 | Proposal requested for an `inconclusive` flag (if the backend chooses to block these) |
| `proposal_unavailable` | 422 | Agent could not produce a proposal |
| `invalid_state` | 409 | Decision on a proposal that is not `pending_review` |
| `validation_error` | 400 | e.g. empty `includedFiles`, empty revision note, empty PR title |
| `not_approved` | 409 | PR requested for a proposal that is not `approved` |
| `already_exists` | 409 | PR already created for this proposal |
| `no_approved_files` | 422 | PR requested but the approval has no files (Phase 6, proposed) |
| `github_auth_expired` | 401 | GitHub credentials expired or revoked (Phase 6, proposed) |
| `github_forbidden` | 403 | Connected account or app lacks permission to push or open PRs (Phase 6, proposed) |
| `repo_not_found` | 404 | Repository renamed, deleted or inaccessible (Phase 6, proposed) |
| `invalid_base_branch` | 422 | Base branch missing or protected (Phase 6, proposed) |
| `rate_limited` | 429 | GitHub rate limit; please include a readable retry time in `message` (Phase 6, proposed) |
| `github_error` | 502 | Any other GitHub API failure (Phase 6, proposed) |

Unknown codes are handled by HTTP status (401/403/404/429/5xx), so new codes degrade gracefully.

## Data types

Mirrors `src/types/`. Optional/nullable fields are marked.

```ts
type Level = "high" | "medium" | "low";                     // confidence & risk
type FlagStatus = "likely_active" | "potentially_stale" | "inconclusive";
// There is deliberately no "safe_to_delete" status.

interface ConnectionStatus {
  github:    { status: "connected" | "not_connected" | "error"; repoFullName: string | null;
               defaultBranch: string | null; repoUrl: string | null; connectedAt: string | null; error?: string };
  flagsmith: { status: "connected" | "not_connected" | "error"; projectName: string | null;
               environmentName: string | null; connectedAt: string | null; error?: string };
}

interface ScanRun {
  scanId: string; status: "queued" | "running" | "completed" | "failed";
  startedAt: string; completedAt: string | null;
  progress: number | null;      // 0–100 if known
  currentStep: string | null;   // e.g. "Searching for flag references"
  commitSha: string | null; error?: string;
}

interface FindingsResponse {
  scan: ScanRun;
  summary: { totalFlags: number; likelyActive: number; potentiallyStale: number; inconclusive: number };
  findings: FindingSummary[];
}

interface FindingSummary {
  id: string; flagKey: string; status: FlagStatus;
  confidence: Level; referenceCount: number; cleanupRisk: Level;
}

interface FindingDetail extends FindingSummary {
  rationale: string;            // why it was classified this way
  evidenceSummary: string;
  signals: { label: string; detail: string;
             pointsTo: "stale" | "active" | "neutral";
             weight: "strong" | "weak" }[];   // "disabled" / "no recent evaluations" should be "weak"
  references: { path: string; line: number | null; snippet: string; kind?: "direct" | "dynamic" | "config";
                // Proposed optional fields (question 26). The UI works without them:
                symbol?: string | null;    // enclosing function/component, null = module scope
                context?: "condition" | "call" | "import" | "comment" | "test" | "other" }[];
  flagsmith: { enabled: boolean | null; lastEvaluatedAt: string | null; createdAt: string | null; description?: string | null };
  limitations: string[];        // always shown in the UI
  latestProposalId: string | null;
  scanCoverage?: {              // Proposed (question 27). Absent = shown as "unknown", never "complete"
    complete: boolean; skippedPaths?: string[]; unresolvedReferences?: number;
    evaluationWindowDays?: number | null; environmentsChecked?: string[];
  };
}

interface CleanupProposal {
  id: string; findingId: string; flagKey: string;
  status: "pending_review" | "approved" | "rejected" | "revision_requested" | "pr_created";
  revision: number;             // 1, 2, 3…
  summary: string;
  files: { path: string; changeType: "modified" | "deleted"; explanation: string;
           diff?: string;                    // unified diff (preferred)
           before?: string; after?: string;  // alternative: full contents
         }[];
  includedFiles: string[] | null;            // set on approval
  suggestedPrTitle: string; suggestedPrBody: string;
  createdAt: string; decidedAt: string | null; decisionReason: string | null;
  pullRequest: PullRequestInfo | null;
}

interface PullRequestInfo {
  url: string; number: number; status: "open" | "draft" | "merged" | "closed";
  branch: string;               // source (head) branch
  createdAt: string;
  // Proposed optional fields (question 17); shown as "Not provided" when absent:
  title?: string; baseBranch?: string; repoFullName?: string;
  files?: string[];             // must equal the approved includedFiles; the UI warns on mismatch
  additions?: number; deletions?: number;
}

interface ActivityPage {
  events: { id: string;
            type: "repo_connected" | "flagsmith_connected" | "scan_started" | "scan_completed" | "scan_failed"
                | "findings_generated" | "proposal_created" | "proposal_approved" | "proposal_rejected"
                | "revision_requested" | "pr_creation_started" | "pr_created" | "pr_creation_failed"
                | "pr_existing_detected";   // last three added in Phase 6 (proposed)
            message: string; actor: string; createdAt: string;
            meta?: { scanId?: string; findingId?: string; flagKey?: string; proposalId?: string; pullRequestUrl?: string } }[];
  nextCursor: string | null;    // pass as ?before= for the next page
}
```

## Open questions for Person A

1. Backend stack, port, and CORS policy. Alternatively, should the frontend proxy through Next.js route handlers so the browser only talks to its own origin?
2. Are scans async (the frontend polls endpoint 3), or should we use SSE/WebSockets?
3. Diff format: unified diff per file (preferred), or before/after contents?
4. Is blocking proposals for `inconclusive` findings a backend rule, or should the frontend allow it with a warning?
5. Revision (9b): does the agent regenerate code using the note? The frontend expects a **new** proposal object with `revision` incremented.
6. Should PRs be opened as **draft** by default? The frontend can show either.
7. Who writes activity events? The assumption is the backend records every event, including decisions made via 9a/9b/10.

### Gaps found while building the UI (Phase 3–4) — proposals, not yet agreed

8. **Latest *completed* scan.** `GET /scans/latest` returns the newest scan even while it is running, and findings are only available for completed scans. During a scan, or after a browser reload mid-scan, the UI cannot show the previous results. Suggestion: `GET /scans/latest?status=completed`, or a `previousCompletedScanId` field on `ScanRun`.
9. **Per-finding detection history.** The UI's "Last detected" is currently the completion time of the scan that produced the finding (the only timestamp available). If the backend tracks it, optional `firstDetectedAt` / `lastDetectedAt` on `FindingSummary` would give a real per-flag history.
10. **Reference details vs. count.** `referenceCount` can exceed `references.length` (e.g. a count of 14 with 3 returned). The UI states the gap honestly. Is the list intentionally truncated? If so, a `referencesTruncated: boolean`, or a paginated `GET /findings/{id}/references`, would make it explicit.
11. **Flag inventory.** The Feature Flags page needs every flag in the Flagsmith environment, including flags never seen in code, e.g. `GET /flags`. Not in the contract yet.

### Questions from the proposal review UI (Phase 5)

12. **Proposal history.** Findings only expose `latestProposalId`. A revision chain (revision 1 → 2 → 3) can't be listed. Suggestion: `GET /findings/{findingId}/proposals`, or `previousProposalId` / `nextProposalId` on `CleanupProposal`.
13. **Diff conventions.** The UI accepts one unified diff per file (with or without `---`/`+++` headers) or full `before`/`after` contents, and shows unparseable diffs raw. Please confirm: deleted files as `@@ -1,N +0,0 @@`; are renamed or binary files possible? If so, a `binary: true` flag or a `renamedFrom` path would be needed.
14. **Revision response.** The UI expects 9b to return the **new** proposal (`revision + 1`) and the old one to become `revision_requested` with the note in `decisionReason`. If the backend only records the request and regenerates later (async), we need a status such as `generating` on the new proposal.
15. **(Superseded by the endpoint 10 requirements above.)** **Approval scope.** `includedFiles` is the subset the developer kept. Should the backend reject an approval whose `includedFiles` contains paths not in the proposal (the mock ignores them), and should a later PR (endpoint 10) only contain `includedFiles`?

### Questions from the pull request workflow (Phase 6)

16. **Please confirm the endpoint 10 requirements** (server-side status check, files only from stored `includedFiles`, empty-approval rejection, idempotency, never merge, no credentials in responses). The frontend's checks are UX, not security.
17. **Richer `PullRequestInfo`:** optional `title`, `baseBranch`, `repoFullName`, `files`, `additions` and `deletions` (see the types above). Without them the success page shows "Not provided by the backend". `files` in particular lets the UI confirm the PR matches the approval.
18. **GitHub error codes:** please use the proposed codes (`github_auth_expired`, `github_forbidden`, `repo_not_found`, `invalid_base_branch`, `rate_limited`, `github_error`, `no_approved_files`) or tell us yours. For rate limits a `retryAfterSeconds` field would let the UI show a countdown.
19. **Listing PRs:** `GET /pull-requests` (or PRs on the proposals list) for the Pull Requests page. It currently reads `pr_created` events from the activity log.
20. **Base/source branch:** optional `baseBranch` in the endpoint 10 request plus `GET /repository/branches` would let the developer choose the target. Until then the UI uses the repository's default branch, read-only. A `suggestedBranch` on proposals would let the UI show the source branch before creation.
21. **Activity events:** the frontend cannot write activity (no endpoint), so the backend should record `pr_creation_started`, `pr_created` (with `pullRequestUrl`, number and repo in the message), `pr_creation_failed` (with a redacted reason) and `pr_existing_detected`. "PR link opened" is not recorded, because there is no reliable signal and no endpoint.

### Questions from the Activity log and final integration (Phases 7–8)

22. **Server-side activity filtering.** The Activity page filters by category (scans, proposals, pull requests, connections, failures) **on the events loaded so far** and says so. `GET /activity?type=pr_created,pr_creation_failed` (or `?category=`) would let filters search the full history without paging.
23. **Repository on events.** Events don't say which repository they belong to. The page shows the connected repository as context. A `meta.repoFullName` field would make each entry self-contained, which matters if several repositories are ever supported.
24. **Event types not in the contract.** The requested log includes "repository/Flagsmith **disconnected**" and "finding **classification changed**", but there are no such `ActivityType`s, and the frontend doesn't invent them. Suggested: `repo_disconnected`, `flagsmith_disconnected`, `finding_reclassified` (with old and new status in `meta`).
25. **Demo persistence (informational).** The mock backend now stores demo data in the browser's `localStorage` (demo data only, no secrets) and syncs open tabs. This has no effect on the real backend.

### Questions from the signature features (Dependency Detective, Evidence, Risk, Impact, Timeline) — proposed, not agreed

All five features run on today's endpoints and data. The fields below would make them more precise. Until the backend sends them, the UI shows "Unknown" or a reduced view. It never fills the gap with a guess. The demo data includes these fields so the full experience can be shown, and it is labelled as demo data.

26. **Reference `symbol` and `context` (optional, on each reference).** *Why:* the Dependency Detective draws flag → file → function. Without `symbol` it can only show flag → file → line. The risk preview's "conditional branches" factor needs `context: "condition"`; without it that factor is **Unknown**. Test detection currently relies on file names (a labelled heuristic); `context: "test"` would replace that. `line` may also be `null` when the scanner can't resolve a line, and the UI shows "line unknown".
27. **`scanCoverage` on findings (optional).** *Why:* "No references found" means very different things after a full scan and after a partial one. With `complete: false` and `skippedPaths`, Evidence Intelligence lists the gap as missing evidence and the risk preview rates coverage **High**. When the field is absent, coverage is rated **Unknown**, never assumed complete.
28. **Flag state history, proposed `GET /flags/{flagKey}/history`.** *Why:* the lifecycle timeline can only show what has a real timestamp: Flagsmith `createdAt`, `lastEvaluatedAt`, scan completion and activity events. Enable/disable changes are listed as a gap. A history endpoint backed by the Flagsmith audit log (`[{at, change: "enabled"|"disabled"|"value_changed"|"segment_changed", actor?}]`) would fill that gap. Not built in the frontend; no fake history is shown.
29. **Pull request merge status.** *Why:* the impact report marks "Pull request merged" as reached only when `pullRequest.status === "merged"`. The backend would need to refresh status from GitHub (webhook or on read) and ideally add `mergedAt`. Until then the report says "Not merged (PR status: open)" and the timeline states that merge status is not tracked.
30. **Suggested tests (optional, `suggestedTests?: string[]` on proposals).** *Why:* the impact report lists test files found by name or `context: "test"`. If the backend can map changed code to covering tests, the report would show them instead of the generic "run the suites covering the included files".

### Questions from integration readiness and QA — proposed, not agreed

31. **Response validation (implemented in the frontend; please confirm).** The live client now checks responses (`src/lib/api/normalize.ts`):
    - **Rejected** with a clear `invalid_response` error and Retry:
      - an empty `200` body
      - a non-JSON `200`
      - a finding without `id`, `flagKey`, a valid `status`, `confidence`, `cleanupRisk` or a numeric `referenceCount` (an unknown status such as `safe_to_delete`, or a numeric confidence, is also rejected)
      - a findings list without `scan`, `summary` or a `findings` array
      - an activity page without `events`
    - **Accepted, with the gap written into `limitations`:**
      - a finding missing `references`: the UI does not read this as zero references
      - a finding missing `signals`
      - a finding missing `flagsmith`: enabled state and evaluation times become unknown, not "disabled"
      - a finding missing `rationale`: the UI says "No explanation was provided by the backend"
    - Please make sure the backend always sends the required fields.
32. **Idempotent POSTs.** The UI blocks double clicks, and a timed-out PR request reloads the proposal to find an existing PR. A user retrying `POST /findings/{id}/proposals` after a timeout could still create two proposals. Suggested: accept an `Idempotency-Key` header on POSTs (the frontend can send one per user action), or return the existing pending proposal for the finding.
33. **No secrets in error or connection text.** The frontend redacts token-shaped strings in every error message, connection error and activity message as defence in depth. The backend should never put credentials in `error.message`, `ConnectionStatus.*.error` or `ScanRun.error`.
34. **Bare HTTP errors.** Errors without an `{error:{code,message}}` body now show status-specific guidance (401, 403, 404, 409, 429, 5xx). Sending the error body is still preferred, so users see the real reason.
35. **Scanner acceptance fixture.** `tests/fixtures/scanner-repo` is a small repository with known references and traps: comments, a look-alike flag key, a runtime-built key, a test file, YAML config, a Markdown doc, and an excluded `src/generated/` path. `expected.json` holds the ground truth. Run the scanner on it, save the `references` per flag as JSON, then run `node tests/fixtures/score-scanner.mjs <output.json>` to list missed references, false positives and wrong symbols or contexts.

No new endpoint is required for the impact report: it is computed in the browser from the proposal (endpoint 7), the finding (6) and connections (1). The Markdown export is generated client-side and contains no tokens.

## Change log

| Version | Change |
|---|---|
| draft-0.1 | Initial proposal in IMPLEMENTATION_PLAN.md §6 |
| draft-0.2 | Added `GET /scans/latest`, revision endpoint (9b), `includedFiles` on approval, `revision`/`flagKey`/suggested PR text on proposals, `currentStep`/`commitSha` on scans, `latestProposalId` on findings, error-code table, cursor pagination for activity |
| draft-0.2 (notes) | No contract changes in Phases 3–4. Open questions 8–11 added from UI work. |
| draft-0.2 (notes) | Phase 5 uses endpoints 6, 7, 8, 9a and 9b unchanged. Open questions 12–15 added. |
| draft-0.3 (proposed) | Phase 6: endpoint 10 backend requirements; optional `PullRequestInfo` fields; GitHub error codes; three PR activity types; questions 16–21. Request shape unchanged (`{title, body}`). |
| draft-0.3 (notes) | Phases 7–8: Activity page uses endpoint 11 as-is (cursor pagination via `before`). Questions 22–25 added. |
| 1.0 (implemented) | Person A's backend integrated through the dashboard's `/api` server layer. Added: `RiskLevel` (`unknown`), reference `column`/`evidenceId`/`sdkMethod`/`patchSupported`, nullable `snippet`, `kind` `unresolved`, finding `possibleReferenceCount`/`proposalAvailable`/`blockers`/`evidenceRecords`/`explanation`/`environments`/`branchComparison`, scan `dataSource`/`details`, connection `capabilities`/`backend`, proposal `provenance`, six backend activity types. Questions 26–27 answered by Person A in another form (evidence IDs and patchability instead of symbol/context; coverage in scan metadata). Revision endpoint (9b) unsupported by the backend → 501. |
| draft-0.4 (notes) | Integration QA: frontend response validation, status messages and redaction (no contract change); questions 31–35 (validation, idempotent POSTs, secret-free errors, error bodies, scanner fixture). |
| draft-0.4 (proposed) | Signature features: optional reference `symbol`/`context`, nullable `line`, optional `scanCoverage`; proposed `GET /flags/{flagKey}/history`, merge-status refresh, `suggestedTests`. Questions 26–30. No existing field changed meaning. |
