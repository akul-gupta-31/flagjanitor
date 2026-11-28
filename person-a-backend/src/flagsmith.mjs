import { fail, jsonRead, Problem } from './common.mjs';

const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const keyOf = (row) =>
  Number.isSafeInteger(row.id) && row.id > 0 && typeof row.name === 'string' && row.name.length > 0;
const MAX_FLAGS = 120;
function featureIntent(row) {
  const description = typeof row.description === 'string' ? row.description : '';
  const on = description.includes('[cleanup:on]');
  const off = description.includes('[cleanup:off]');
  if (on && off) return 'conflict';
  return on ? 'on' : off ? 'off' : null;
}

export class Management {
  constructor({ base, token, projectId, expectedEnvironments = [], fetcher = fetch }) {
    this.base = new URL(base.endsWith('/') ? base : base + '/');
    if (
      this.base.protocol !== 'https:' &&
      !(
        this.base.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(this.base.hostname)
      )
    )
      fail(400, 'config', 'Use HTTPS for Flagsmith or HTTP on loopback.');
    this.token = token;
    this.projectId = projectId;
    this.expected = expectedEnvironments;
    this.fetcher = fetcher;
  }
  async read(url) {
    const target = new URL(url, this.base);
    if (target.origin !== this.base.origin || !target.pathname.startsWith(this.base.pathname))
      fail(502, 'upstream_shape', 'Flagsmith returned an unexpected pagination URL.');
    return jsonRead(target, { Authorization: 'Api-Key ' + this.token }, 'Flagsmith', this.fetcher);
  }
  async list(path) {
    let url = new URL(path, this.base);
    const rows = [],
      seen = new Set();
    while (url) {
      if (seen.has(url.href) || seen.size >= 50)
        fail(502, 'pagination', 'Flagsmith pagination did not complete.');
      seen.add(url.href);
      const data = await this.read(url);
      const batch = Array.isArray(data) ? data : data?.results;
      if (!Array.isArray(batch)) fail(502, 'upstream_shape', 'Flagsmith did not return a list.');
      rows.push(...batch);
      const next = data.next;
      if (next != null && typeof next !== 'string')
        fail(502, 'upstream_shape', 'Invalid Flagsmith page cursor.');
      if (!next && count(data.count) !== null && rows.length !== data.count)
        fail(502, 'pagination', 'Flagsmith returned an incomplete list.');
      url = next ? new URL(next, url) : null;
    }
    return rows;
  }
  async projects() {
    return (await this.list('projects/'))
      .filter((r) => keyOf(r) && r.id === this.projectId)
      .map(({ id, name }) => ({ id, name }));
  }
  async environments() {
    const rows = await this.list('environments/?project=' + this.projectId);
    if (
      rows.some((r) => !keyOf(r) || r.project !== this.projectId) ||
      new Set(rows.map((r) => r.id)).size !== rows.length
    )
      fail(502, 'upstream_shape', 'Unexpected environment identity in Flagsmith response.');
    if (!rows.length || this.expected.some((id) => !rows.some((r) => r.id === id)))
      fail(409, 'environment_coverage', 'A configured environment is missing or inaccessible.');
    return rows.sort((a, b) => a.id - b.id);
  }
  async optional(path) {
    try {
      return await this.list(path);
    } catch (e) {
      if (e instanceof Problem) return null;
      throw e;
    }
  }
  async environmentState(row, env, edge, projectSegments) {
    const state = row.environment_feature_state;
    const envPath =
      typeof env.api_key === 'string' && env.api_key
        ? 'environments/' + encodeURIComponent(env.api_key) + '/'
        : null;
    let identities =
      row.is_num_identity_overrides_complete === false ? null : count(row.num_identity_overrides);
    if (identities === null && edge === true && envPath) {
      const overrides = await this.optional(envPath + 'edge-identity-overrides?feature=' + row.id);
      identities = overrides?.length ?? null;
    }
    const deps = envPath
      ? await this.optional(envPath + 'features/' + row.id + '/dependencies/')
      : null;
    const segments = count(row.num_segment_overrides);
    const rules = [];
    if (segments > 0) {
      const query = '?environment=' + env.id + '&feature=' + row.id;
      const [names, states] = await Promise.all([
        this.optional('features/feature-segments/' + query),
        this.optional('features/featurestates/' + query),
      ]);
      for (const s of states ?? []) {
        const n = names?.find((item) => item.id === s.feature_segment);
        if (!n || typeof s.enabled !== 'boolean') continue;
        let label = typeof n.segment_name === 'string' ? n.segment_name.trim() : '';
        if (!label && Number.isSafeInteger(n.segment) && n.segment > 0) {
          const catalog = await projectSegments();
          label = catalog.get(n.segment) ?? 'Segment #' + n.segment;
        }
        if (label) rules.push({ segment: label, enabled: s.enabled });
      }
    }
    rules.sort(
      (a, b) => a.segment.localeCompare(b.segment) || Number(a.enabled) - Number(b.enabled),
    );
    return {
      id: env.id,
      name: env.name,
      enabled: typeof state?.enabled === 'boolean' ? state.enabled : null,
      plain_boolean:
        state && Object.hasOwn(state, 'feature_state_value')
          ? state.feature_state_value === null
          : null,
      segment_overrides: segments,
      identity_overrides: identities,
      prerequisites: deps?.length ?? null,
      rules,
    };
  }
  async listFlags() {
    const project = await this.read('projects/' + this.projectId + '/');
    if (!keyOf(project) || project.id !== this.projectId)
      fail(502, 'upstream_shape', 'Unexpected Flagsmith project.');
    const envs = await this.environments();
    const flags = new Map();
    // One catalog per scan. Revalidation starts a fresh read.
    let catalog;
    const projectSegments = () => {
      catalog ??= this.optional(
        'projects/' + project.id + '/segments/?include_feature_specific=true',
      ).then((rows) => new Map((rows ?? []).filter(keyOf).map((s) => [s.id, s.name])));
      return catalog;
    };
    for (const env of envs) {
      const rows = await this.list(
        'projects/' + project.id + '/features/?environment=' + env.id + '&is_archived=false',
      );
      if (rows.length > MAX_FLAGS)
        fail(422, 'scope_limit', 'The hackathon build supports up to 120 flags per environment.');
      const seen = new Set();
      for (const row of rows) {
        if (!keyOf(row) || seen.has(row.name))
          fail(502, 'upstream_shape', 'A feature has a missing or duplicate identifier.');
        seen.add(row.name);
        const meta = {
          id: row.id,
          key: row.name,
          type: row.type ?? null,
          archived: row.is_archived ?? null,
          stage: row.lifecycle_stage ?? null,
          intent: featureIntent(row),
        };
        const flag = flags.get(row.name) ?? { ...meta, environments: [] };
        if (Object.keys(meta).some((k) => flag[k] !== meta[k]))
          fail(409, 'config_changed', 'Flag metadata changed during collection. Rescan.');
        flag.environments.push(
          await this.environmentState(row, env, project.use_edge_identities, projectSegments),
        );
        flags.set(row.name, flag);
      }
    }
    return {
      project: { id: project.id, name: project.name },
      environments: envs.map(({ id, name }) => ({ id, name })),
      flags: [...flags.values()].sort((a, b) => a.key.localeCompare(b.key)),
    };
  }
}
