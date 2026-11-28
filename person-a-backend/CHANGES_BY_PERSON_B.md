# Changes made by Person B during integration

The untouched original is `../FlagJanitor-Person-A.zip`. This folder is the working copy the dashboard runs against. Compare with `unzip -p ../FlagJanitor-Person-A.zip flagjanitor/<path>`.

| File | Change | Why |
|---|---|---|
| `src/scanner.mjs` (`inspectTextOnly`) | Text-only files (HTML, Python, Go…) now match **whole flag keys** (not preceded or followed by a letter, digit, `_` or `-`), with regex characters escaped. Output format unchanged. | A plain `indexOf` credited `checkout_v2` with mentions of `checkout_v2_beta`, and `promo` with `promo_old`. Those false references were shown as evidence and wrongly blocked the flag. Reproduced before fixing. |
| `test/person-b-fixes.test.mjs` | New regression tests for the fix above. | Your original 27 tests are unchanged and still pass. |

Nothing else was changed: routes, response shapes, the decision policy, the grounded-brief agent, the Flagsmith adapter and the repository reader are as delivered.

## Notes for Person A (not changed, worth a look)

- `GET /scans/{id}/findings/{key}` appends an `inspect_flag_references` event and re-runs `explain()` (and the model, if configured) on every call. The dashboard caches one inspection per finding to avoid repeated model calls, but other clients would multiply them.
- Scans and proposals live in memory for one hour (at most 12 scans). After a restart or expiry, validation and proposals for older scans return `404 scan_expired`. The dashboard shows that error rather than hiding it.
- The Flagsmith adapter reads no evaluation timestamps or creation dates. The dashboard shows them as unknown (not as "never evaluated"). If Flagsmith usage data becomes available, an `evaluations` field would let Evidence Intelligence use it.
