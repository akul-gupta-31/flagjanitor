import { createHash } from 'node:crypto';

export class Problem extends Error {
  constructor(status, code, message, details) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}
export function fail(status, code, message, details) {
  throw new Problem(status, code, message, details);
}
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const blobSHA = (bytes) =>
  createHash('sha1')
    .update('blob ' + bytes.length + '\0')
    .update(bytes)
    .digest('hex');
export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
export const digest = (value) => sha256(JSON.stringify(canonical(value)));
export async function jsonRead(url, headers, provider, fetcher = fetch) {
  let response;
  try {
    response = await fetcher(url, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    fail(502, 'upstream_unreachable', provider + ' could not be reached.');
  }
  if (!response.ok)
    fail(
      502,
      'upstream_status',
      provider + ' returned HTTP ' + response.status + '. Check access and configuration.',
    );
  try {
    return await response.json();
  } catch {
    fail(502, 'upstream_shape', provider + ' returned invalid JSON.');
  }
}
