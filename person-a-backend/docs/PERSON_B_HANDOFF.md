# FlagJanitor dashboard handoff

Person A’s Node service discovers Flagsmith evidence, reads source, and prepares a reviewable change. Person B owns the dashboard, GitHub identity and write operations. Both can work against the offline fixture immediately.

## Get a first result

Run `npm ci && npm start` in the backend folder. The fixture server listens on `http://127.0.0.1:4317`. Call it from a Next.js route handler or server action. If configured, attach `Authorization: Bearer $FLAGJANITOR_API_TOKEN` on that server. Keep the token out of `NEXT_PUBLIC_*`. The service rejects direct browser-origin requests.

```sh
curl -sS http://127.0.0.1:4317/v1/scans \
  -H 'Content-Type: application/json' \
  -d '{"mode":"demo","repository":"demo"}'
```

The response returns `scan_id`, `status: "completed"`, `mode`, `project`, `environments`, `repository`, `coverage`, `metrics` and `started_at`. Coverage separates AST-parsed `scanned_files` from the paths in `text_only_files`. A literal reference in a text-only file blocks its matching flag. An unresolved SDK access can affect every flag. The route waits for the scan. Show a pending state until the request resolves. A second POST starts a separate scan. Use GET with the returned ID to revisit it. See `docs/example-response.json` for captured, machine-readable responses to the calls below.

## HTTP contract v1

All paths start with `/v1`. URL-encode flag keys. POST calls with an empty body do not require a content type. For `POST /scans`, use JSON.

| Call | Response | Dashboard use |
| --- | --- | --- |
| `GET /connections` | `{schema_version, modes, repositories, model_configured}` | Available repository aliases and modes. A configured model may still fall back at runtime. |
| `GET /projects?mode=live` | `{projects:[{id,name}]}` | Server-allowed project. Omit query for fixture. |
| `GET /environments?mode=live` | `{environments:[{id,name}]}` | Visible environment names, with expected IDs checked when configured. |
| `POST /scans` | HTTP 201, scan metadata | Body `{"mode":"live","repository":"shop"}` or the demo example above. |
| `GET /scans/{id}` | Scan metadata | Header, coverage and measured elapsed time. |
| `GET /scans/{id}/findings` | `{findings: Finding[]}` | Render statuses, confidence, risk and reference counts. |
| `GET /scans/{id}/findings/{key}` | `{finding,brief}` | Cited explanation, source locations, configuration and branch comparison. May invoke the configured model. |
| `POST /scans/{id}/findings/{key}/proposal` | Proposal with `changes[]`, `diff`, `brief` | Build the preview. HTTP 409 includes blockers when the case is unresolved. |
| `POST /scans/{id}/proposals/{proposal_id}/validate` | `{valid:true,mode,base_revision,proposal_id,requires_human_approval:true,checked_at}` | Re-fetch code and configuration immediately before the PR operation. |
| `GET /scans/{id}/events` | `{events:[{time,actor,action,detail}]}` | Chronological backend activity. Append your human/PR events in your application. |

### What to render

- `status` is one of `likely_active`, `potentially_stale`, `inconclusive`. `confidence` describes the classification. Only `proposal_available` controls the preview button. The fixture candidate is medium confidence and medium cleanup risk.
- `reference_count` counts definite literal SDK reads. `possible_reference_count` counts ambiguous mentions. `references[]` gives `file`, one-based `line` and `column`, `kind`, `evidence_id` and `patch_supported`. For GitHub repos, link to the exact commit from scan metadata.
- `evidence[]` maps a stable ID *within this finding* to an observation. `blockers[]` has a code, message in `text`, and citations. `brief.reasoning[]` quotes the cited observation. Display `brief.mode`, any fallback `note`, and the human review checks. The modes are `llm_grounded` and `deterministic`.
- `branch_comparison` may be null. Otherwise show `reference`, the assumption, the hypothetical retained state and `cases[]`. A case contains `audience`, `environment`, `configured_expression`, `proposed_expression`, `branch_changes` and `citation`. A named rule is a configured scenario. No identity or traffic count has been measured.
- Each `changes[]` entry provides repository-relative `path`, `before_blob_sha`, `after_blob_sha`, proposed UTF-8 `content` and a unified `diff`. The top-level fields include `base_revision`, `evidence_digest`, `proposal_id`, `flag_key`, and `requires_human_approval`.

### Approve and create the PR

1. Bind the approval to the exact displayed proposal, authenticated reviewer, repository, base commit and blob IDs. A fixture revision starts with `fixture-`. Keep demo approval local; only a live GitHub commit can be a PR base.
2. If the user edits the patch, show the revised diff, identify it as a human edit, hash the revised content, and obtain approval for that exact version. FlagJanitor’s proposal ID and after-blob IDs describe its original bytes.
3. Call the validation route. On `409 stale_proposal`, start a fresh scan and show the new diff for review. Validation is a point-in-time check. Verify the GitHub branch head and before-blob IDs again at write time.
4. Create the review branch from `base_revision` and commit only the approved content. Use a single commit for multi-file proposals. Deduplicate retries using the proposal ID (plus edited-content hash for human edits). Record reviewer, time and PR URL.
5. The backend’s revalidation records an evidence check. The approval itself belongs to your server.

### Errors

All API failures have shape `{"error":{"code":"…","message":"…","details":{…}}}`. Details are optional.

| HTTP | Common codes | Handling |
| --- | --- | --- |
| 400 / 415 | `bad_repository`, `invalid_body`, `bad_mode`, `json_required` | Fix request fields, content type or server mapping. |
| 401 / 403 | `unauthorized`, `server_only` | Use a server-side call with the configured bearer token. |
| 404 | `scan_expired`, `unknown_flag`, `unknown_proposal` | Rescan or use the returned IDs. |
| 409 | `proposal_blocked`, `stale_proposal`, `environment_coverage`, `config_changed` | Render the blocker or perform a fresh scan after restoring coverage. |
| 422 | `scope_limit`, `incomplete_tree`, `repository_unreadable` | Check the repo/ref, narrow the source root or use a local Git checkout. |
| 502 / 503 | `upstream_status`, `upstream_unreachable`, `live_unconfigured` | Inspect the server’s provider setup. Display the actual error. |

### Quick acceptance check

On the fixture: five findings, exactly one preview, a named **Legacy billing** exception on `invoice_v2`, and a possible dynamic match on `offer_student`. An accepted `checkout_v2` preview collapses a five-line if/else into a single return statement in `src/checkout.ts`. The model badge accurately reflects the planner that produced the review. The screen should never show a PR link before GitHub confirms creation.
