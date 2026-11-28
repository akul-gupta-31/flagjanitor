import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApi } from '../src/server.mjs';

const live = process.argv[2] === '--live';
const useModel = process.argv[2] === '--model';
if (useModel && !process.env.OPENAI_API_KEY && !process.env.FLAGJANITOR_MODEL_BASE) {
  console.error(
    'Set OPENAI_API_KEY or FLAGJANITOR_MODEL_BASE in .env to run the model-backed fixture.',
  );
  process.exit(1);
}
const env = live
  ? process.env
  : useModel
    ? {
        FLAGJANITOR_API_TOKEN: randomUUID(),
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
        FLAGJANITOR_MODEL: process.env.FLAGJANITOR_MODEL,
        FLAGJANITOR_MODEL_BASE: process.env.FLAGJANITOR_MODEL_BASE,
      }
    : {};
const server = createApi({ env });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/v1/';
async function call(route, method = 'GET', input) {
  const headers = { 'Content-Type': 'application/json' };
  if (env.FLAGJANITOR_API_TOKEN) headers.Authorization = 'Bearer ' + env.FLAGJANITOR_API_TOKEN;
  const res = await fetch(base + route, {
    method,
    headers,
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error.message);
  return json;
}
try {
  const mode = live ? 'live' : 'demo',
    repository = live ? process.argv[3] : 'demo';
  const scan = await call('scans', 'POST', { mode, repository });
  const prefix = 'scans/' + scan.scan_id;
  const { findings } = await call(prefix + '/findings');
  console.log('\nFlagJanitor  /  ' + (live ? 'LIVE CONNECTION' : 'OFFLINE FIXTURE') + '\n');
  console.log(scan.project.name + ' • ' + scan.environments.map((e) => e.name).join(' + '));
  console.log(
    scan.repository.revision +
      ' • ' +
      scan.coverage.scanned_files +
      ' parsed files • ' +
      scan.coverage.text_only_files.length +
      ' text-only • ' +
      findings.length +
      ' flags • ' +
      scan.metrics.elapsed_ms +
      ' ms\n',
  );
  console.table(
    findings.map((f) => ({
      flag: f.flag_key,
      classification: f.status,
      SDK_reads: f.reference_count,
      possible: f.possible_reference_count,
      preview: f.proposal_available,
    })),
  );
  const witness = findings.find((f) => f.evidence.some((e) => e.id.startsWith('W')));
  if (witness) {
    const detail = await call(prefix + '/findings/' + encodeURIComponent(witness.flag_key));
    console.log('\nWhy ' + witness.flag_key + ' stays in code:');
    for (const fact of detail.brief.reasoning.slice(0, 5))
      console.log('  [' + fact.citation + '] ' + fact.text);
    for (const row of detail.finding.branch_comparison?.cases ?? [])
      if (row.branch_changes)
        console.log(
          '  If we kept ' +
            (detail.finding.branch_comparison.hypothetical_keep_enabled ? 'ON' : 'OFF') +
            ' for ' +
            row.audience +
            ': ' +
            row.configured_expression +
            ' → ' +
            row.proposed_expression,
        );
    try {
      await call(
        prefix + '/findings/' + encodeURIComponent(witness.flag_key) + '/proposal',
        'POST',
      );
    } catch (e) {
      console.log('  Patch blocked: ' + e.message);
    }
  }
  const candidate = findings.find((f) => f.proposal_available);
  if (candidate) {
    const p = await call(
      prefix + '/findings/' + encodeURIComponent(candidate.flag_key) + '/proposal',
      'POST',
    );
    console.log(
      '\nProposed change for ' + candidate.flag_key + ' • ' + p.brief.mode + '\n' + p.diff,
    );
    await call(prefix + '/proposals/' + p.proposal_id + '/validate', 'POST');
    console.log('Evidence rechecked. Human review required.\n');
  }
  const { events } = await call(prefix + '/events');
  console.log('Activity: ' + events.map((e) => e.action).join(' → '));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  server.close();
  server.closeAllConnections();
}
