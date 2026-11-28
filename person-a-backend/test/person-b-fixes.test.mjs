// Regression tests for fixes made by Person B during integration (see CHANGES_BY_PERSON_B.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scanRepository } from '../src/scanner.mjs';

test('text-only files match whole flag keys, not substrings of longer keys', () => {
  const snapshot = {
    files: [],
    gaps: [],
    textFiles: [
      {
        path: 'app/views.py',
        text: '# mentions checkout_v2_beta and promo_old\nif flags.has_feature("checkout_v2_beta"):\n    pass\nlabel = "checkout_v2"\n',
      },
    ],
  };
  const r = scanRepository(snapshot, ['checkout_v2', 'checkout_v2_beta', 'promo']);
  const at = (key) => r.byKey.get(key).map((x) => `${x.line}:${x.column}`);
  assert.deepEqual(at('checkout_v2'), ['4:10'], 'only the exact key on line 4');
  assert.deepEqual(at('checkout_v2_beta'), ['1:12', '2:23']);
  assert.deepEqual(at('promo'), [], '"promo_old" is not "promo"');
});

test('keys with regex characters are matched literally', () => {
  const snapshot = { files: [], gaps: [], textFiles: [{ path: 'a.py', text: 'x = "a.b"\ny = "aXb"\n' }] };
  const r = scanRepository(snapshot, ['a.b']);
  assert.deepEqual(r.byKey.get('a.b').map((x) => x.line), [1]);
});
