/**
 * Helpers over scanner references. Everything here is derived from the API
 * data; nothing is inferred beyond what the fields say.
 */
import type { CodeReference } from "@/types";

/**
 * Test file by filename convention (*.test.ts, *.spec.tsx, __tests__/, tests/).
 * This is a naming heuristic and is labelled as such in the UI.
 */
const TEST_PATH = /(^|\/)(__tests__|tests?|spec)\/|[._-](test|spec)\.[cm]?[jt]sx?$/i;
export function isTestPath(path: string): boolean {
  return TEST_PATH.test(path);
}

export function isTestReference(r: CodeReference): boolean {
  return r.context === "test" || isTestPath(r.path);
}

/**
 * Server-side code by path convention (api/, server/, middleware, route
 * handlers). A heuristic for risk; labelled as such in the UI.
 */
const SERVER_PATH = /(^|\/)(api|server|middleware)(\/|\.)|(^|\/)route\.[cm]?[jt]s$|(^|\/)middleware\.[cm]?[jt]s$/i;
export function isServerPath(path: string): boolean {
  return SERVER_PATH.test(path);
}

const refKey = (r: CodeReference) => `${r.path}\u0000${r.line ?? "?"}\u0000${r.snippet}`;

/** Removes exact duplicates (same path, line and snippet), keeping order. */
export function dedupeReferences(refs: CodeReference[]): { unique: CodeReference[]; duplicates: number } {
  const seen = new Set<string>();
  const unique: CodeReference[] = [];
  for (const r of refs) {
    const k = refKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(r);
  }
  return { unique, duplicates: refs.length - unique.length };
}

/** References grouped by file, in first-seen order. */
export function groupByFile(refs: CodeReference[]): Array<{ path: string; refs: CodeReference[] }> {
  const map = new Map<string, CodeReference[]>();
  for (const r of refs) map.set(r.path, [...(map.get(r.path) ?? []), r]);
  return [...map.entries()].map(([path, rs]) => ({ path, refs: rs }));
}

/** True when the scanner reported enclosing symbols for these references (field present). */
export const hasSymbolInfo = (refs: CodeReference[]) => refs.length > 0 && refs.every((r) => r.symbol !== undefined);
/** True when the scanner reported usage context for these references. */
export const hasContextInfo = (refs: CodeReference[]) => refs.length > 0 && refs.every((r) => r.context !== undefined);
