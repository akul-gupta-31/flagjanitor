import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch } from 'diff';
import vm from 'node:vm';
import ts from 'typescript';
import { readRepo } from '../src/repository.mjs';
import { demoFlags } from '../src/fixture.mjs';
import { blobSHA } from '../src/common.mjs';
import { scanRepository } from '../src/scanner.mjs';
import { inspectFlag } from '../src/decision.mjs';
import { proposeCleanup } from '../src/agent.mjs';

const sdk = "import client from '@flagsmith/flagsmith';\n";
const call = "client.hasFeature('checkout_v2')";
function examine(source, customize = () => {}, ext = 'ts') {
  const config = demoFlags(),
    flag = config.flags[0];
  customize(flag);
  const path = 'src/shop.' + ext;
  const snapshot = {
    id: 'sample',
    revision: 'ab'.repeat(20),
    files: [{ path, text: source, sha: blobSHA(Buffer.from(source)) }],
    gaps: [],
  };
  const analysis = scanRepository(snapshot, [flag.key]);
  const finding = inspectFlag(flag, config.environments, analysis);
  const proposal = () => proposeCleanup(snapshot, analysis, finding, 'test-evidence');
  return { finding, proposal };
}
test('fixture distinguishes active, dynamic and absent cases and shows two branch labels for the segment exception', async () => {
  const s = await readRepo({ id: 'demo' }),
    cfg = demoFlags();
  const a = scanRepository(
    s,
    cfg.flags.map((f) => f.key),
  );
  const findings = Object.fromEntries(
    cfg.flags.map((f) => [f.key, inspectFlag(f, cfg.environments, a)]),
  );
  assert.equal(findings.checkout_v2.proposal_available, true);
  const inv = findings.invoice_v2;
  assert.equal(inv.status, 'likely_active');
  assert.equal(inv.proposal_available, false);
  const trap = inv.branch_comparison.cases.find((c) => c.audience === 'Legacy billing');
  assert.equal(trap.configured_expression, "'Request an invoice'");
  assert.equal(trap.proposed_expression, "'Download PDF'");
  assert.equal(trap.branch_changes, true);
  assert.equal(findings.express_shipping.status, 'likely_active');
  assert.deepEqual(
    [findings.offer_student.reference_count, findings.offer_student.possible_reference_count],
    [0, 1],
  );
  assert.equal(findings.winter_banner.status, 'inconclusive');
});
test('compiler resolves an aliased SDK import and does not attribute shadowed lookups or comments to it', () => {
  let r = examine(
    sdk + "// client.hasFeature('checkout_v2')\nexport const label=" + call + ' ? 1 : 2;',
  );
  assert.deepEqual([r.finding.reference_count, r.finding.possible_reference_count], [1, 0]);
  r = examine(sdk + 'function x(client: any){return ' + call + ' ? 1 : 2;}');
  assert.equal(r.finding.reference_count, 0);
  assert.equal(r.finding.proposal_available, false);
});
test('ambiguous strings, aliases, unbounded keys and remote config each block preview', () => {
  for (const extra of [
    "const name='checkout_v2';",
    'const proxy=client;',
    'client.hasFeature(userKey);',
    "client.getValue('checkout_v2');",
    "client['hasFeature'](key);",
    'const f = client.hasFeature;',
    "client?.hasFeature('checkout_v2') ? 0:1;",
  ]) {
    const { finding } = examine(sdk + 'export const value=' + call + ' ? 3 : 1;\n' + extra);
    assert.equal(finding.proposal_available, false, extra);
  }
});
test('unsupported branch shapes, comments and overlapping edits never produce a partial diff', () => {
  for (const body of [
    'if (' + call + ') useIt();',
    'const item=' + call + ' ? 1 /* rationale */ : 2;',
    'const item=' + call + ' ? (' + call + ' ? 1 : 2) : 3;',
    'const x = ' + call + ';',
  ]) {
    const { finding, proposal } = examine(sdk + body);
    assert.equal(finding.proposal_available, false);
    assert.throws(proposal, { code: 'proposal_blocked' });
  }
});
test('each policy condition is independently sufficient to withhold a patch', () => {
  const variants = [
    (f) => {
      f.environments.pop();
    },
    (f) => {
      f.environments[0].identity_overrides = null;
    },
    (f) => {
      f.environments[0].identity_overrides = 1;
    },
    (f) => {
      f.environments[0].prerequisites = 1;
    },
    (f) => {
      f.environments[0].plain_boolean = false;
    },
    (f) => {
      f.archived = true;
    },
    (f) => {
      f.type = 'MULTIVARIATE';
    },
    (f) => {
      f.stage = 'permanent';
    },
    (f) => {
      f.intent = 'off';
    },
    (f) => {
      f.intent = 'conflict';
    },
    (f) => {
      f.intent = null;
      f.environments.forEach((e) => (e.enabled = false));
    },
    (f) => {
      f.environments[0].enabled = false;
    },
  ];
  for (const customize of variants)
    assert.equal(
      examine(sdk + 'export const t=' + call + ' ? 1 : 2;', customize).finding.proposal_available,
      false,
    );
});
test('a native to_remove stage plus corroboration can qualify without an owner marker', () => {
  const { finding } = examine(sdk + 'export const v=' + call + ' ? 1:2;', (f) => {
    f.intent = null;
    f.stage = 'to_remove';
  });
  assert.equal(finding.proposal_available, true);
});
test('an unparsable source file makes the finding inconclusive', () => {
  assert.equal(
    examine(sdk + 'const x=' + call + ' ? 1 : 2; const = }').finding.status,
    'inconclusive',
  );
});
test('multiple edits apply exactly, preserve Unicode and operator precedence for both retained states', () => {
  const source =
    sdk +
    '// café 🔬\nexport function cost(n: number){return 3 * (' +
    call +
    ' ? n + 1 : n - 2);}' +
    '\nexport function count(){return ' +
    call +
    ' ? 5 : 2;}\n';
  function execute(code, enabled) {
    const js = ts.transpileModule(code, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const context = { exports: {}, require: () => ({ default: { hasFeature: () => enabled } }) };
    vm.runInNewContext(js, context, { timeout: 1000 }); // Only this authored test fixture is executed.
    return [context.exports.cost(8), context.exports.count()];
  }
  for (const enabled of [true, false]) {
    const { proposal } = examine(source, (f) => {
      f.intent = enabled ? 'on' : 'off';
      f.environments.forEach((e) => (e.enabled = enabled));
    });
    const [change] = proposal().changes;
    assert.equal(applyPatch(source, change.diff), change.content);
    assert.equal(change.after_blob_sha, blobSHA(Buffer.from(change.content)));
    assert.deepEqual(execute(source, enabled), execute(change.content, enabled));
  }
});
test('TSX child expression is preserved and reparses', () => {
  const source =
    sdk + 'export const badge=<main>{' + call + ' ? <strong>On</strong> : null}</main>;';
  const { proposal } = examine(source, () => {}, 'tsx');
  assert.match(proposal().changes[0].content, /<main>\{\(<strong>On<\/strong>\)\}<\/main>/);
});

test('eligible braced if/else preserves lexical scope and the observable result for ON and OFF', () => {
  const source =
    "import { default as client } from 'flagsmith';\n" +
    "export function price(){ const label='outside'; let shown; if (" +
    call +
    ") { const label='inside'; shown=label; } else { const label='old'; shown=label; } return [shown,label].join('/'); }";
  const run = (code, state) => {
    const js = ts.transpileModule(code, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText;
    const ctx = { exports: {}, require: () => ({ default: { hasFeature: () => state } }) };
    vm.runInNewContext(js, ctx, { timeout: 500 });
    return ctx.exports.price();
  };
  for (const enabled of [true, false]) {
    const { proposal } = examine(source, (f) => {
      f.intent = enabled ? 'on' : 'off';
      f.environments.forEach((e) => (e.enabled = enabled));
    });
    const [edit] = proposal().changes;
    assert.equal(applyPatch(source, edit.diff), edit.content);
    assert.equal(run(edit.content, enabled), run(source, enabled));
    assert.equal(run(edit.content, enabled), enabled ? 'inside/outside' : 'old/outside');
  }
});
test('if/else leaves hoisting, condition directives, optional or compound checks for human review', () => {
  for (const src of [
    'if (' + call + ') { return 1; } else { var lifted=2; } return lifted;',
    'if (' + call + ') { return 1; } else { function local(){} }',
    'if (' + call + ') { return 1; } /* keep */ else { return 2; }',
    'if (' + call + ' && ready) { return 1; } else { return 2; }',
    "if (client?.hasFeature('checkout_v2')) {return 1;} else {return 2;}",
    'if (' + call + ') { return 1; } else if (ready) {return 2;}',
  ])
    assert.equal(examine(sdk + 'function x(){' + src + '}').finding.proposal_available, false, src);
});
test('named default and type-only specifiers resolve, while unrelated named exports do not', () => {
  const suffix = ' export function item(){if (' + call + ") {return 'new';} else {return 'old';}}";
  const good = examine(
    "import {type IFlagsmith, default as client} from '@flagsmith/flagsmith';" + suffix,
  );
  assert.match(good.proposal().changes[0].content, /function item\(\)\{return 'new';\}/);
  assert.equal(
    examine("import {fake as client} from 'flagsmith';" + suffix).finding.proposal_available,
    false,
  );
});
test('simple assignments stay readable, and value-to-reference sensitive expressions stay blocked', () => {
  const { proposal } = examine(sdk + 'const label=' + call + " ? 'v2' : 'v1';");
  assert.match(proposal().changes[0].content, /const label='v2';/);
  for (const expr of [
    '(' + call + ' ? obj.method : obj.old)()',
    'delete (' + call + ' ? obj.a : obj.b)',
    'typeof (' + call + ' ? missing : old)',
  ])
    assert.equal(examine(sdk + expr + ';').finding.proposal_available, false);
});
test('text-only files produce file/line evidence per key, and a dynamic foreign-language call blocks unresolved scope', () => {
  const sample = demoFlags(),
    flags = sample.flags;
  const app = { path: 'app.ts', text: sdk + 'const result=' + call + ' ? 1 : 2;' };
  const classify = (textFiles) => {
    const analysis = scanRepository(
      { files: [app], textFiles, gaps: [] },
      flags.map((f) => f.key),
    );
    return flags.map((f) => inspectFlag(f, sample.environments, analysis));
  };
  const [candidate, invoice] = classify([
    { path: 'index.html', text: '<h1>Shop</h1>' },
    {
      path: 'invoice.py',
      text: 'from flagsmith import Flagsmith\nflags.is_feature_enabled("invoice_v2")',
    },
  ]);
  assert.equal(candidate.proposal_available, true);
  assert.ok(candidate.limitations.some((x) => x.includes('Text-only')));
  assert.ok(
    invoice.references.some((r) => r.file === 'invoice.py' && r.line === 2 && !r.patch_supported),
  );
  for (const text of [
    'flags.is_feature_enabled(key)',
    'flags.is_feature_enabled("checkout" + suffix)',
  ]) {
    const [blocked] = classify([{ path: 'other.py', text }]);
    assert.ok(blocked.blockers.some((b) => b.code === 'coverage_gap'));
  }
});
