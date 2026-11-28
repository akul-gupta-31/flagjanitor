import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Management } from '../src/flagsmith.mjs';
import { readRepo } from '../src/repository.mjs';
import { blobSHA } from '../src/common.mjs';
import { makeService } from '../src/service.mjs';
import { demoFlags } from '../src/fixture.mjs';
import { explain } from '../src/agent.mjs';

const feature = {
  id: 20,
  name: 'checkout_v2',
  type: 'STANDARD',
  is_archived: false,
  description: 'Ready [cleanup:on]',
  lifecycle_stage: 'live',
  environment_feature_state: { enabled: true, feature_state_value: null },
  num_segment_overrides: 0,
  num_identity_overrides: 0,
};
function upstream(custom = () => undefined, expectedEnvironments = []) {
  const calls = [];
  const fetcher = async (url, opts) => {
    calls.push([String(url), opts]);
    const { pathname: p, searchParams: q } = new URL(url);
    const customReply = custom(p, q);
    if (customReply !== undefined)
      return customReply instanceof Response ? customReply : Response.json(customReply);
    if (p.endsWith('/projects/1/'))
      return Response.json({ id: 1, name: 'Shop', use_edge_identities: true });
    if (p.endsWith('/projects/'))
      return Response.json({
        results: [{ id: 1, name: 'Shop', secret: 'PRIVATE' }],
        next: null,
        count: 1,
      });
    if (p.endsWith('/environments/'))
      return Response.json([{ id: 2, name: 'Production', project: 1, api_key: 'envKey' }]);
    if (p.endsWith('/projects/1/features/'))
      return Response.json({ results: [feature], next: null, count: 1 });
    if (p.endsWith('/dependencies/')) return Response.json({ results: [] });
    throw Error('Unexpected path');
  };
  return {
    api: new Management({
      base: 'https://flags.example/api/v1/',
      token: 'secret-token',
      projectId: 1,
      expectedEnvironments,
      fetcher,
    }),
    calls,
  };
}
test('live adapter uses scoped GETs, filters returned project metadata and reads dependencies', async () => {
  const { api, calls } = upstream();
  assert.deepEqual(await api.projects(), [{ id: 1, name: 'Shop' }]);
  const cfg = await api.listFlags();
  assert.equal(cfg.flags[0].environments[0].prerequisites, 0);
  assert.equal(cfg.flags[0].intent, 'on');
  assert.ok(!JSON.stringify(cfg).includes('envKey'));
  assert.ok(!JSON.stringify(cfg).includes('secret-token'));
  assert.ok(calls.some(([u]) => u.includes('environment=2')));
  assert.ok(
    calls.every(
      ([, o]) =>
        !o.method && o.headers.Authorization === 'Api-Key secret-token' && o.redirect === 'error',
    ),
  );
});
test('multi-page lists retain every page and reject untrusted next URLs without sending a token', async () => {
  const { api } = upstream((p, q) =>
    p.endsWith('/projects/')
      ? q.has('page')
        ? { count: 2, results: [{ id: 3, name: 'Other' }], next: null }
        : { count: 2, results: [{ id: 1, name: 'First' }], next: '?page=2' }
      : undefined,
  );
  assert.equal((await api.list('projects/')).length, 2);
  const unsafe = upstream((p) =>
    p.endsWith('/projects/') ? { results: [], next: 'https://other.example/collect' } : undefined,
  );
  await assert.rejects(unsafe.api.projects(), { code: 'upstream_shape' });
  assert.equal(unsafe.calls.length, 1);
  await assert.rejects(upstream(() => ({ results: [], next: null, count: 3 })).api.projects(), {
    code: 'pagination',
  });
});
test('Edge read fallback counts overrides without exporting identities; a denied lookup stays unknown', async () => {
  function mock(p) {
    if (p.endsWith('/features/')) return [{ ...feature, num_identity_overrides: null }];
    if (p.endsWith('/edge-identity-overrides')) return { results: [{ identifier: 'personal-id' }] };
  }
  const cfg = await upstream(mock).api.listFlags();
  assert.equal(cfg.flags[0].environments[0].identity_overrides, 1);
  assert.ok(!JSON.stringify(cfg).includes('personal-id'));
  const denied = await upstream((p) =>
    p.endsWith('/edge-identity-overrides') ? new Response('', { status: 403 }) : mock(p),
  ).api.listFlags();
  assert.equal(denied.flags[0].environments[0].identity_overrides, null);
});
test('named segment evidence is joined by feature-segment ID', async () => {
  const { api } = upstream((p) => {
    if (p.endsWith('/projects/1/features/')) return [{ ...feature, num_segment_overrides: 1 }];
    if (p.endsWith('/feature-segments/')) return [{ id: 81, segment_name: 'Legacy billing' }];
    if (p.endsWith('/featurestates/'))
      return [
        { feature_segment: null, enabled: true },
        { feature_segment: 81, enabled: false },
      ];
  });
  assert.deepEqual((await api.listFlags()).flags[0].environments[0].rules, [
    { segment: 'Legacy billing', enabled: false },
  ]);
});
test('unavailable prerequisites and missing expected environments are handled explicitly', async () => {
  const cfg = await upstream((p) =>
    p.endsWith('/dependencies/') ? new Response('', { status: 404 }) : undefined,
  ).api.listFlags();
  assert.equal(cfg.flags[0].environments[0].prerequisites, null);
  await assert.rejects(upstream(() => undefined, [22]).api.listFlags(), {
    code: 'environment_coverage',
  });
});
test('git input pins committed source, ignores working-tree edits and respects the configured subtree', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flagjanitor-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
  git('init', '-q');
  await mkdir(join(dir, 'src'));
  await writeFile(join(dir, 'src/x.ts'), 'export const x=1;\n');
  await writeFile(join(dir, 'outside.ts'), 'secret');
  git('add', '.');
  git(
    '-c',
    'user.name=FlagJanitor Test',
    '-c',
    'user.email=test@invalid.example',
    'commit',
    '-qm',
    'fixture',
  );
  await writeFile(join(dir, 'src/x.ts'), 'uncommitted change');
  const s = await readRepo({ id: 'local', path: dir, ref: 'HEAD', root: 'src' });
  assert.equal(s.files.length, 1);
  assert.equal(s.files[0].text, 'export const x=1;\n');
  assert.match(s.revision, /^[a-f0-9]{40}$/);
});
test('GitHub source pins commit, verifies git blob identity and refuses truncated inventories', async () => {
  const bytes = Buffer.from('export const result=1;\n'),
    sha = blobSHA(bytes),
    tree = 'a'.repeat(40),
    revision = 'b'.repeat(40);
  const repo = { id: 'shop', github: 'test/shop', ref: 'main' };
  const f = (truncated) => async (url, opts) => {
    assert.equal(new URL(url).origin, 'https://api.github.com');
    assert.equal(opts.headers.Authorization, 'Bearer read-token');
    if (String(url).includes('commits/'))
      return Response.json({ sha: revision, commit: { tree: { sha: tree } } });
    if (String(url).includes('trees/'))
      return Response.json({
        truncated,
        tree: [{ type: 'blob', mode: '100644', sha, path: 'index.ts', size: bytes.length }],
      });
    return Response.json({ encoding: 'base64', content: bytes.toString('base64') });
  };
  assert.equal(
    (await readRepo(repo, { fetcher: f(false), token: 'read-token' })).files[0].sha,
    sha,
  );
  await assert.rejects(readRepo(repo, { fetcher: f(true), token: 'read-token' }), {
    code: 'incomplete_tree',
  });
});
test('agent accepts a cited model plan and rejects fabricated citations or attempts to change the action', async () => {
  const s = makeService({}),
    h = await s.start({ mode: 'demo', repository: 'demo' }),
    f = s.findings(h.scan_id)[0];
  const mock = (plan) => ({
    base: 'http://localhost:8080/v1/',
    fetcher: async (url, o) => {
      const request = JSON.parse(o.body);
      assert.ok(!o.body.includes('return flagsmith'));
      assert.equal(request.response_format.type, 'json_object');
      return Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] });
    },
  });
  const plan = {
    action: 'propose_cleanup',
    citations: ['M1', 'E1', 'R1'],
    checks: ['tests'],
    edit: { tool: 'keep_branch', branch: 'on', sites: ['R1'] },
  };
  assert.equal((await explain(f, mock(plan))).mode, 'llm_grounded');
  for (const change of [
    { citations: ['fake'] },
    { action: 'push_to_main' },
    { edit: { tool: 'keep_branch', branch: 'off', sites: ['R1'] } },
    { edit: { tool: 'keep_branch', branch: 'on', sites: [] } },
  ])
    assert.equal((await explain(f, mock({ ...plan, ...change }))).mode, 'deterministic');
});
test('fresh evidence invalidates proposals on flag configuration or repository revision drift', async () => {
  for (const cause of ['flags', 'repository']) {
    let drift = false;
    const service = makeService(
      {},
      {
        fixture: () => {
          const cfg = demoFlags();
          if (drift && cause === 'flags') cfg.flags[0].environments[0].identity_overrides = 1;
          return cfg;
        },
        readRepo: async (repo) => {
          const s = await readRepo(repo);
          if (drift && cause === 'repository') s.revision += '-changed';
          return s;
        },
      },
    );
    const head = await service.start({ mode: 'demo', repository: 'demo' }),
      id = head.scan_id;
    const p = await service.propose(id, 'checkout_v2');
    assert.equal((await service.validate(id, p.proposal_id)).valid, true);
    drift = true;
    await assert.rejects(service.validate(id, p.proposal_id), { code: 'stale_proposal' });
    assert.equal(service.events(id).at(-1).action, 'proposal_invalidated');
  }
});

test('segment labels fall back by project segment ID and preserve numeric evidence if names are hidden', async () => {
  for (const allowed of [true, false]) {
    let lookups = 0;
    const { api } = upstream((p, q) => {
      if (p.endsWith('/projects/1/features/')) return [{ ...feature, num_segment_overrides: 2 }];
      if (p.endsWith('/feature-segments/'))
        return [
          { id: 81, segment: 7 },
          { id: 82, segment: 9 },
        ];
      if (p.endsWith('/featurestates/'))
        return [
          { feature_segment: 81, enabled: false },
          { feature_segment: 82, enabled: true },
        ];
      if (p.endsWith('/projects/1/segments/')) {
        lookups++;
        assert.equal(q.get('include_feature_specific'), 'true');
        return allowed
          ? [
              { id: 7, name: 'Legacy billing' },
              { id: 9, name: 'Staff' },
            ]
          : new Response('', { status: 403 });
      }
    });
    const [flag] = (await api.listFlags()).flags;
    assert.equal(lookups, 1);
    assert.deepEqual(
      flag.environments[0].rules.map((x) => x.segment),
      allowed ? ['Legacy billing', 'Staff'] : ['Segment #7', 'Segment #9'],
    );
    assert.equal(flag.environments[0].segment_overrides, 2);
  }
});
