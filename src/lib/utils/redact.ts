/**
 * Removes anything that looks like a credential from text before it is shown
 * or stored: GitHub tokens (classic, OAuth, app, refresh, fine-grained),
 * Bearer headers and token=/authorization= pairs. Defence in depth: the
 * backend should never send secrets, but if it echoes one in an error or
 * activity message it must not reach the screen.
 */
const SECRET_PATTERNS: RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(token|access_token|authorization)\s*[=:]\s*["']?[A-Za-z0-9._~+/=-]{8,}["']?/gi,
];

export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((t, re) => t.replace(re, "[redacted]"), text);
}
