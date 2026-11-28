import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { digest, fail } from './common.mjs';
import { Management } from './flagsmith.mjs';
import { configRepos, readRepo } from './repository.mjs';
import { demoFlags } from './fixture.mjs';
import { scanRepository } from './scanner.mjs';
import { inspectFlag } from './decision.mjs';
import { explain, proposeCleanup } from './agent.mjs';

export function makeService(env = process.env, deps = {}) {
  const repos = configRepos(env),
    catalog = [{ id: 'demo' }, ...repos],
    scans = new Map();
  const liveReady = Boolean(
    env.FLAGSMITH_MANAGEMENT_TOKEN && /^[1-9]\d*$/.test(env.FLAGSMITH_PROJECT_ID || ''),
  );
  const live =
    deps.live ??
    (liveReady
      ? new Management({
          token: env.FLAGSMITH_MANAGEMENT_TOKEN,
          projectId: Number(env.FLAGSMITH_PROJECT_ID),
          expectedEnvironments: (env.FLAGSMITH_EXPECT_ENV_IDS || '')
            .split(',')
            .filter(Boolean)
            .map(Number),
          base: env.FLAGSMITH_API_BASE || 'https://api.flagsmith.com/api/v1/',
        })
      : null);
  const flags = (mode) => (mode === 'demo' ? (deps.fixture ?? demoFlags)() : live.listFlags());
  const read = deps.readRepo ?? ((repo) => readRepo(repo, { token: env.GITHUB_READ_TOKEN }));
  const model = deps.model ?? {
    apiKey: env.OPENAI_API_KEY,
    base: env.FLAGJANITOR_MODEL_BASE,
    model: env.FLAGJANITOR_MODEL,
  };
  const log = (scan, type, detail) =>
    scan.events.push({
      time: new Date().toISOString(),
      actor: 'flagjanitor',
      action: type,
      detail,
    });
  function getScan(id) {
    const scan = scans.get(id);
    if (!scan || Date.now() - scan.created > 60 * 60 * 1000) {
      scans.delete(id);
      fail(404, 'scan_expired', 'Scan not found or expired. Start a new scan.');
    }
    return scan;
  }
  function getFinding(scan, key) {
    const f = scan.findings.find((f) => f.flag_key === key);
    if (!f) fail(404, 'unknown_flag', 'Flag was not in this scan.');
    return f;
  }
  const head = (scan) => ({
    scan_id: scan.id,
    status: 'completed',
    mode: scan.mode,
    project: scan.config.project,
    environments: scan.config.environments,
    repository: {
      id: scan.snapshot.id,
      github: scan.snapshot.github,
      ref: scan.snapshot.ref,
      revision: scan.snapshot.revision,
      source_root: scan.snapshot.root,
    },
    started_at: scan.events[0].time,
    coverage: {
      scanned_files: scan.snapshot.files.length,
      ignored_files: scan.snapshot.ignored.length,
      gaps: scan.analysis.gaps,
      dynamic_sites: scan.analysis.dynamic,
      text_only_files: scan.analysis.textOnlyFiles,
    },
    metrics: {
      elapsed_ms: scan.elapsed,
      flags_inspected: scan.findings.length,
      proposal_candidates: scan.findings.filter((f) => f.proposal_available).length,
    },
  });
  return {
    connections: () => ({
      schema_version: 1,
      modes: live ? ['demo', 'live'] : ['demo'],
      repositories: catalog.map(({ id, github, ref, root }) => ({
        id,
        github: github ?? null,
        ref: ref ?? 'fixture',
        source_root: root ?? '.',
      })),
      model_configured: Boolean(model.base || model.apiKey),
    }),
    projects: async (mode) =>
      mode === 'demo'
        ? [demoFlags().project]
        : live
          ? live.projects()
          : fail(503, 'live_unconfigured', 'Configure Flagsmith credentials on the backend.'),
    environments: async (mode) =>
      mode === 'demo'
        ? demoFlags().environments
        : live
          ? (await live.environments()).map(({ id, name }) => ({ id, name }))
          : fail(503, 'live_unconfigured', 'Configure Flagsmith credentials on the backend.'),
    async start({ mode, repository }) {
      if (!['demo', 'live'].includes(mode)) fail(400, 'bad_mode', 'Choose demo or live.');
      const repo = catalog.find((r) => r.id === repository);
      if (!repo || (mode === 'demo') !== (repository === 'demo'))
        fail(400, 'bad_repository', 'Choose a repository matching the requested mode.');
      if (mode === 'live' && !live)
        fail(503, 'live_unconfigured', 'Configure Flagsmith credentials on the backend.');
      const scan = {
        id: randomUUID(),
        created: Date.now(),
        mode,
        repo,
        events: [],
        proposals: new Map(),
      };
      const start = performance.now();
      log(scan, 'scan_started', mode + ' / ' + repo.id);
      const [config, snapshot] = await Promise.all([flags(mode), read(repo)]);
      log(
        scan,
        'list_flags',
        config.flags.length +
          ' Flagsmith records across ' +
          config.environments.length +
          ' environments',
      );
      const analysis = scanRepository(
        snapshot,
        config.flags.map((f) => f.key),
      );
      log(scan, 'scan_repository', snapshot.files.length + ' source files at ' + snapshot.revision);
      const findings = config.flags.map((f) => inspectFlag(f, config.environments, analysis));
      Object.assign(scan, {
        config,
        snapshot,
        analysis,
        findings,
        elapsed: Math.round(performance.now() - start),
      });
      log(scan, 'scan_completed', findings.length + ' findings');
      for (const [id, s] of scans)
        if (Date.now() - s.created > 3600000 || scans.size >= 12) scans.delete(id);
      scans.set(scan.id, scan);
      return head(scan);
    },
    scan: (id) => head(getScan(id)),
    findings: (id) => getScan(id).findings,
    events: (id) => getScan(id).events,
    async inspect(id, key) {
      const scan = getScan(id),
        finding = getFinding(scan, key);
      log(scan, 'inspect_flag_references', key);
      return { finding, brief: await explain(finding, model) };
    },
    async propose(id, key) {
      const scan = getScan(id),
        f = getFinding(scan, key);
      if (!f.proposal_available) {
        log(scan, 'proposal_blocked', key);
        fail(409, 'proposal_blocked', f.evidence_summary, { blockers: f.blockers });
      }
      const flag = scan.config.flags.find((row) => row.key === key);
      const fingerprint = digest({
        project: scan.config.project,
        environments: scan.config.environments,
        flag,
      });
      const brief = await explain(f, model);
      const proposal = proposeCleanup(scan.snapshot, scan.analysis, f, fingerprint, brief.edit);
      scan.proposals.set(proposal.proposal_id, { proposal, key });
      log(scan, 'proposal_generated', key + ' / ' + proposal.proposal_id.slice(0, 12));
      return { ...proposal, brief };
    },
    async validate(id, proposalId) {
      const s = getScan(id),
        record = s.proposals.get(proposalId);
      if (!record) fail(404, 'unknown_proposal', 'Proposal not found in this scan.');
      const [cfg, snapshot] = await Promise.all([flags(s.mode), read(s.repo)]);
      const fresh = cfg.flags.find((row) => row.key === record.key);
      const matches =
        fresh &&
        snapshot.revision === record.proposal.base_revision &&
        digest({ project: cfg.project, environments: cfg.environments, flag: fresh }) ===
          record.proposal.evidence_digest;
      log(s, matches ? 'proposal_revalidated' : 'proposal_invalidated', record.key);
      if (!matches)
        fail(
          409,
          'stale_proposal',
          'Code or Flagsmith evidence changed. Rescan and review the new diff.',
        );
      return {
        valid: true,
        proposal_id: proposalId,
        base_revision: snapshot.revision,
        mode: s.mode,
        requires_human_approval: true,
        checked_at: new Date().toISOString(),
      };
    },
  };
}
