const onOff = (v) => (v === true ? 'ON' : v === false ? 'OFF' : 'unknown');
const SCOPE =
  'Review covers the selected repository root and visible project environments. Runtime SDK fallbacks, deployments and other consumers require human review.';
const CHECK =
  'Removing this lookup also removes its SDK evaluation event. Confirm SDK initialization, offline/default behaviour and the rollback plan.';

export function inspectFlag(flag, envs, analysis) {
  const refs = analysis.byKey.get(flag.key) ?? [];
  const evidence = [],
    blocks = [];
  const add = (group, text) => {
    const id = group + (evidence.filter((e) => e.id.startsWith(group)).length + 1);
    evidence.push({ id, text });
    return id;
  };
  const block = (code, text, citations = []) => blocks.push({ code, text, citations });
  const visibleRefs = refs.map(({ edit, ...r }) => {
    const id = add(
      'R',
      r.file +
        ':' +
        r.line +
        ':' +
        r.column +
        ' — ' +
        r.kind +
        (r.kind === 'possible_dynamic'
          ? ' (matching prefix ' + JSON.stringify(r.prefix) + ')'
          : ''),
    );
    return { ...r, evidence_id: id, patch_supported: Boolean(edit) };
  });
  const intentEvidence = add(
    'M',
    flag.intent
      ? 'Flagsmith description contains cleanup intent: ' + flag.intent + '.'
      : 'Flagsmith lifecycle stage: ' + (flag.stage ?? 'unknown') + '.',
  );
  const envEvidence = [],
    contexts = [];
  for (const e of flag.environments) {
    const id = add(
      'E',
      e.name +
        ': default ' +
        onOff(e.enabled) +
        ', segment overrides ' +
        (e.segment_overrides ?? 'unknown') +
        ', identity overrides ' +
        (e.identity_overrides ?? 'unknown') +
        ', prerequisites ' +
        (e.prerequisites ?? 'unknown') +
        '.',
    );
    envEvidence.push(id);
    contexts.push({ environment: e.name, audience: 'Environment default', enabled: e.enabled, id });
    if (e.rules.length)
      for (const r of e.rules) {
        const w = add(
          'W',
          e.name +
            ' / ' +
            r.segment +
            ': configured segment rule ' +
            onOff(r.enabled) +
            '; environment default ' +
            onOff(e.enabled) +
            '.',
        );
        contexts.push({ environment: e.name, audience: r.segment, enabled: r.enabled, id: w });
        block('segment_rule', 'The ' + r.segment + ' segment has its own rule in ' + e.name + '.', [
          id,
          w,
        ]);
      }
    if (e.segment_overrides > 0 && !e.rules.length)
      block('segment_rule', 'A segment has its own rule in ' + e.name + '.', [id]);
    if (e.identity_overrides > 0)
      block('identity_override', 'An identity has its own setting in ' + e.name + '.', [id]);
    if (e.prerequisites > 0)
      block('prerequisite', 'Evaluation depends on another flag in ' + e.name + '.', [id]);
    if (
      [
        e.enabled,
        e.segment_overrides,
        e.identity_overrides,
        e.prerequisites,
        e.plain_boolean,
      ].includes(null)
    )
      block('unknown_context', 'The configuration inventory is incomplete in ' + e.name + '.', [
        id,
      ]);
    if (e.plain_boolean === false)
      block(
        'remote_config',
        'The flag also carries a remote configuration value in ' + e.name + '.',
        [id],
      );
  }
  if (!envs.length || envs.some((env) => !flag.environments.some((e) => e.id === env.id)))
    block(
      'missing_environment',
      'The flag was missing in at least one expected environment.',
      envEvidence,
    );
  const states = new Set(
    flag.environments.map((e) => e.enabled).filter((v) => typeof v === 'boolean'),
  );
  const keep = states.size === 1 ? [...states][0] : null;
  if (states.size > 1)
    block('environment_split', 'The environment defaults select different branches.', envEvidence);
  if (flag.type !== 'STANDARD' || flag.archived !== false || flag.stage === 'permanent')
    block(
      'protected_kind',
      'The flag is permanent, archived, multivariate, or has unknown metadata.',
      [intentEvidence],
    );
  const durableIntent =
    ['on', 'off'].includes(flag.intent) || ['stale', 'to_remove'].includes(flag.stage);
  if (!durableIntent || flag.intent === 'conflict')
    block('no_retirement_signal', 'No unambiguous retirement signal was found.', [intentEvidence]);
  if (['on', 'off'].includes(flag.intent) && keep !== null && (flag.intent === 'on') !== keep)
    block('intent_mismatch', 'The owner marker disagrees with the observed defaults.', [
      intentEvidence,
      ...envEvidence,
    ]);
  if (!refs.length)
    block('no_references', 'No literal SDK use was found within the inspected scope.');
  const ambiguous = visibleRefs.filter((r) => !r.patch_supported);
  if (ambiguous.length)
    block(
      'unsupported_use',
      'A possible lookup or code shape needs inspection.',
      ambiguous.slice(0, 5).map((r) => r.evidence_id),
    );
  if (analysis.gaps.length)
    block('coverage_gap', 'Source coverage is incomplete.', [add('C', analysis.gaps.join(' | '))]);
  const sorted = refs
    .filter((r) => r.edit)
    .sort((a, b) => a.file.localeCompare(b.file) || a.edit.start - b.edit.start);
  if (
    sorted.some(
      (r, i) => i && sorted[i - 1].file === r.file && sorted[i - 1].edit.end > r.edit.start,
    )
  )
    block('overlap', 'Nested conditionals require a manual edit.');
  const active = blocks.some((b) =>
    ['segment_rule', 'identity_override', 'environment_split', 'prerequisite'].includes(b.code),
  );
  const direct = refs.some((r) => ['hasFeature', 'getValue'].includes(r.kind));
  const qualified = !blocks.length && keep !== null;
  const status = qualified
    ? 'potentially_stale'
    : active || (direct && blocks.every((b) => b.code === 'no_retirement_signal'))
      ? 'likely_active'
      : 'inconclusive';
  const risk = qualified ? 'medium' : active ? 'high' : 'unknown';
  const first =
    blocks.find((b) => b.citations.some((id) => id.startsWith('W'))) ??
    blocks.find((b) =>
      ['environment_split', 'identity_override', 'prerequisite'].includes(b.code),
    ) ??
    blocks.find((b) =>
      ['unsupported_use', 'no_references', 'unknown_context', 'coverage_gap'].includes(b.code),
    ) ??
    blocks[0];
  const summary = qualified
    ? 'Retirement signal and matching defaults support keeping the ' +
      onOff(keep) +
      ' branch for human review.'
    : (first?.text ?? 'The available evidence is inconclusive.');
  const scenarioKeep = flag.intent === 'on' ? true : flag.intent === 'off' ? false : keep;
  const exampleIndex = refs.findIndex((r) => r.edit);
  let branch_comparison = null;
  if (scenarioKeep !== null && exampleIndex >= 0) {
    const { edit } = refs[exampleIndex];
    const snippet = (enabled) => (enabled ? edit.yes : edit.no).slice(0, 180);
    branch_comparison = {
      assumption:
        'Compare the configured rule in isolation. Segment priority, identity membership and live traffic are not replayed.',
      reference: visibleRefs[exampleIndex].evidence_id,
      hypothetical_keep_enabled: scenarioKeep,
      cases: contexts
        .filter((c) => typeof c.enabled === 'boolean')
        .map((c) => ({
          environment: c.environment,
          audience: c.audience,
          citation: c.id,
          configured_expression: snippet(c.enabled),
          proposed_expression: snippet(scenarioKeep),
          branch_changes: c.enabled !== scenarioKeep,
        })),
    };
  }
  return {
    flag_key: flag.key,
    branch_comparison,
    status,
    confidence: qualified
      ? 'medium'
      : active
        ? 'high'
        : status === 'likely_active'
          ? 'medium'
          : 'low',
    cleanup_risk: risk,
    reference_count: refs.filter((r) => r.kind === 'hasFeature' || r.kind === 'getValue').length,
    possible_reference_count: refs.filter(
      (r) => r.kind === 'possible_dynamic' || r.kind === 'unresolved_literal',
    ).length,
    references: visibleRefs,
    environments: flag.environments,
    evidence_summary: summary,
    evidence,
    blockers: blocks,
    limitations: [
      SCOPE,
      CHECK,
      ...(analysis.textOnlyFiles?.length
        ? [
            'Text-only coverage for ' +
              analysis.textOnlyFiles.length +
              ' file(s). Review wrappers and runtime-computed keys outside the supported SDK patterns.',
          ]
        : []),
      ...analysis.gaps,
    ],
    proposal_available: qualified,
    keep_enabled: qualified ? keep : null,
  };
}
