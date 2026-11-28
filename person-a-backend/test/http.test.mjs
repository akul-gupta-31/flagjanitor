import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApi } from '../src/server.mjs';
import { demoRoot } from '../src/repository.mjs';

async function listen(server, t) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  return 'http://127.0.0.1:' + server.address().port;
}
test('zero-credential demo exposes the handoff contract, blocked evidence and a read-only preview', async (t) => {
  const base = await listen(createApi({ env: {} }), t);
  const get = (url) => fetch(base + '/v1/' + url);
  const created = await fetch(base + '/v1/scans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'demo', repository: 'demo' }),
  });
  assert.equal(created.status, 201);
  const id = (await created.json()).scan_id;
  assert.equal((await (await get('scans/' + id + '/findings')).json()).findings.length, 5);
  const refused = await fetch(base + '/v1/scans/' + id + '/findings/invoice_v2/proposal', {
    method: 'POST',
  });
  assert.equal(refused.status, 409);
  assert.ok((await refused.json()).error.details.blockers.length);
  const ok = await fetch(base + '/v1/scans/' + id + '/findings/checkout_v2/proposal', {
    method: 'POST',
  });
  const p = await ok.json();
  assert.ok(p.requires_human_approval);
  assert.ok(p.diff.includes('Pay securely'));
  const validation = await fetch(
    base + '/v1/scans/' + id + '/proposals/' + p.proposal_id + '/validate',
    { method: 'POST' },
  );
  assert.equal((await validation.json()).valid, true);
  assert.equal(
    (await fetch(base + '/v1/scans/' + id + '/approve', { method: 'POST' })).status,
    404,
  );
  assert.equal((await get('projects?mode=live')).status, 503);
});
test('server boundary checks origin, bearer credential, request shape and unknown routes', async (t) => {
  const base = await listen(createApi({ env: { FLAGJANITOR_API_TOKEN: 'server-key' } }), t);
  const auth = { Authorization: 'Bearer server-key', 'Content-Type': 'application/json' };
  assert.equal((await fetch(base + '/v1/connections')).status, 401);
  assert.equal(
    (
      await fetch(base + '/v1/connections', {
        headers: { ...auth, Origin: 'https://elsewhere.invalid' },
      })
    ).status,
    403,
  );
  assert.equal(
    (await fetch(base + '/v1/scans', { method: 'POST', headers: auth, body: '{"path":"/tmp"}' }))
      .status,
    400,
  );
  assert.equal((await fetch(base + '/v1/anything', { headers: auth })).status, 404);
  assert.throws(() => createApi({ env: { OPENAI_API_KEY: 'example' } }), { code: 'config' });
});
test('live-mode HTTP flow connects an actual Git checkout to a local Flagsmith API double and refuses a changed rule', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flagjanitor-http-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'shop'));
  await cp(join(demoRoot, 'src'), join(dir, 'shop/src'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
  git('init', '-q');
  git('add', '.');
  git(
    '-c',
    'user.name=FJ Tests',
    '-c',
    'user.email=tests@example.invalid',
    'commit',
    '-qm',
    'fixture',
  );
  let override = 0,
    requests = 0;
  const upstream = http.createServer((req, res) => {
    assert.equal(req.headers.authorization, 'Api-Key management-key');
    assert.equal(req.method, 'GET');
    requests++;
    const u = new URL(req.url, 'http://local');
    let data;
    if (u.pathname === '/api/v1/projects/1/')
      data = { id: 1, name: 'Example', use_edge_identities: false };
    if (u.pathname === '/api/v1/environments/')
      data = [{ id: 2, name: 'Production', api_key: 'private-environment-token', project: 1 }];
    if (u.pathname === '/api/v1/projects/1/features/' && u.searchParams.get('environment') === '2')
      data = [
        {
          id: 9,
          name: 'checkout_v2',
          is_archived: false,
          type: 'STANDARD',
          description: '[cleanup:on]',
          environment_feature_state: { enabled: true, feature_state_value: null },
          num_segment_overrides: 0,
          num_identity_overrides: override,
          is_num_identity_overrides_complete: true,
        },
      ];
    if (u.pathname.endsWith('/dependencies/')) data = { results: [] };
    res.writeHead(data ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data ?? {}));
  });
  const mockURL = await listen(upstream, t);
  const server = createApi({
    env: {
      FLAGJANITOR_API_TOKEN: 'server-key',
      FLAGSMITH_MANAGEMENT_TOKEN: 'management-key',
      FLAGSMITH_PROJECT_ID: '1',
      FLAGSMITH_API_BASE: mockURL + '/api/v1/',
      FLAGSMITH_EXPECT_ENV_IDS: '2',
      FLAGJANITOR_REPOS: JSON.stringify([{ id: 'shop', path: dir, ref: 'HEAD', root: 'shop/src' }]),
    },
  });
  const base = await listen(server, t);
  const post = (path, obj) =>
    fetch(base + '/v1/' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer server-key', 'Content-Type': 'application/json' },
      body: JSON.stringify(obj),
    });
  const scan = await (await post('scans', { mode: 'live', repository: 'shop' })).json();
  assert.equal(scan.mode, 'live');
  assert.equal(scan.metrics.proposal_candidates, 1);
  assert.equal(scan.coverage.scanned_files, 3);
  assert.deepEqual(scan.coverage.text_only_files, ['shop/src/index.html']);
  const p = await (await post('scans/' + scan.scan_id + '/findings/checkout_v2/proposal')).json();
  assert.match(p.base_revision, /^[a-f0-9]{40}$/);
  assert.equal(p.changes[0].path, 'shop/src/checkout.ts');
  assert.ok(!JSON.stringify([p, scan]).includes('private-environment-token'));
  override = 1;
  const result = await post('scans/' + scan.scan_id + '/proposals/' + p.proposal_id + '/validate');
  assert.equal(result.status, 409);
  assert.equal((await result.json()).error.code, 'stale_proposal');
  assert.ok(requests >= 8);
});
