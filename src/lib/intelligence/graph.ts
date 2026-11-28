/**
 * Dependency Detective graph model, built strictly from scanner references.
 *
 * Shape: flag → file → symbol (when the scanner reports enclosing symbols) or
 * flag → file → reference (line) otherwise. Only DIRECT references exist in
 * the data, so this is a direct-reference map. No indirect edges are inferred.
 */
import type { CodeReference, FindingDetail, ReferenceContext } from "@/types";
import { dedupeReferences, groupByFile, isTestReference, isTestPath } from "./references";

export type GraphNodeKind = "flag" | "file" | "symbol" | "reference";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  /** Parent file node id for symbol/reference nodes. */
  fileId?: string;
  path?: string;
  isTest?: boolean;
  /** Symbol name; null = module scope; undefined = not reported. */
  symbol?: string | null;
  refs: CodeReference[];
}

export interface GraphEdge {
  from: string;
  to: string;
  /** Strongest context on the edge, when known. */
  context?: ReferenceContext;
  dynamic: boolean;
}

export interface ReferenceGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  meta: {
    files: number;
    testFiles: number;
    references: number;
    reportedCount: number;
    /** Scanner reported more references than it returned details for. */
    incomplete: boolean;
    duplicatesRemoved: number;
    missingLines: number;
    /** Leaf level is functions/components (true) or individual lines (false). */
    hasSymbols: boolean;
    dynamic: number;
  };
}

const CONTEXT_RANK: Record<ReferenceContext, number> = { condition: 5, call: 4, test: 3, import: 2, other: 1, comment: 0 };
const strongest = (refs: CodeReference[]) =>
  refs.map((r) => r.context).filter((c): c is ReferenceContext => !!c).sort((a, b) => CONTEXT_RANK[b] - CONTEXT_RANK[a])[0];

export function buildReferenceGraph(finding: Pick<FindingDetail, "flagKey" | "references" | "referenceCount">): ReferenceGraph {
  const { unique, duplicates } = dedupeReferences(finding.references);
  const flagId = "flag";
  const nodes: GraphNode[] = [{ id: flagId, kind: "flag", label: finding.flagKey, refs: unique }];
  const edges: GraphEdge[] = [];
  const files = groupByFile(unique);
  // Source files first, then tests, each in scanner order.
  files.sort((a, b) => Number(isTestPath(a.path)) - Number(isTestPath(b.path)));

  for (const { path, refs } of files) {
    const fileId = `file:${path}`;
    const isTest = refs.some(isTestReference);
    nodes.push({ id: fileId, kind: "file", label: path.split("/").pop() ?? path, path, isTest, refs });
    edges.push({ from: flagId, to: fileId, context: strongest(refs), dynamic: refs.some((r) => r.kind === "dynamic") });

    const symbolsKnown = refs.every((r) => r.symbol !== undefined);
    if (symbolsKnown) {
      const bySymbol = new Map<string, CodeReference[]>();
      for (const r of refs) {
        const key = r.symbol ?? "";
        bySymbol.set(key, [...(bySymbol.get(key) ?? []), r]);
      }
      for (const [key, rs] of bySymbol) {
        const id = `sym:${path}#${key}`;
        nodes.push({ id, kind: "symbol", label: key || "(module scope)", fileId, path, isTest, symbol: key || null, refs: rs });
        edges.push({ from: fileId, to: id, context: strongest(rs), dynamic: rs.some((r) => r.kind === "dynamic") });
      }
    } else {
      refs.forEach((r, i) => {
        const id = `ref:${path}:${r.line ?? "?"}:${i}`;
        // Backend facts (SDK call, evidence ID) make the node self-explanatory; absent in demo data.
        const how = r.sdkMethod ?? (r.kind === "dynamic" ? "runtime key" : r.kind === "unresolved" ? "mention" : null);
        const base = r.line === null ? "line unknown" : `line ${r.line}`;
        nodes.push({ id, kind: "reference", label: [base, how, r.evidenceId].filter(Boolean).join(" · "), fileId, path, isTest, refs: [r] });
        edges.push({ from: fileId, to: id, context: r.context, dynamic: r.kind === "dynamic" });
      });
    }
  }

  return {
    nodes,
    edges,
    meta: {
      files: files.length,
      testFiles: files.filter((f) => f.refs.some(isTestReference)).length,
      references: unique.length,
      reportedCount: finding.referenceCount,
      incomplete: unique.length + duplicates < finding.referenceCount,
      duplicatesRemoved: duplicates,
      missingLines: unique.filter((r) => r.line === null).length,
      hasSymbols: files.length > 0 && files.every((f) => f.refs.every((r) => r.symbol !== undefined)),
      dynamic: unique.filter((r) => r.kind === "dynamic").length,
    },
  };
}

export interface LaidOutNode extends GraphNode {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const LAYOUT = { colX: [0, 250, 540], nodeW: [180, 210, 230], nodeH: 34, rowGap: 14, pad: 24 } as const;

/**
 * Deterministic three-column layout (flag | files | leaves). Collapsed files
 * hide their leaves. Files are vertically centred on their leaves.
 */
export function layoutGraph(graph: ReferenceGraph, collapsed: ReadonlySet<string> = new Set()) {
  const { colX, nodeW, nodeH, rowGap, pad } = LAYOUT;
  const row = nodeH + rowGap;
  const out: LaidOutNode[] = [];
  const files = graph.nodes.filter((n) => n.kind === "file");
  let y = pad;
  for (const f of files) {
    const leaves = collapsed.has(f.id) ? [] : graph.nodes.filter((n) => n.fileId === f.id);
    const startY = y;
    for (const leaf of leaves) {
      out.push({ ...leaf, x: colX[2], y, w: nodeW[2], h: nodeH });
      y += row;
    }
    const blockH = Math.max(leaves.length, 1) * row - rowGap;
    out.push({ ...f, x: colX[1], y: startY + (blockH - nodeH) / 2, w: nodeW[1], h: nodeH });
    if (!leaves.length) y += row;
    y += rowGap; // gap between file groups
  }
  const contentH = Math.max(y - rowGap + pad, nodeH + pad * 2);
  const flag = graph.nodes.find((n) => n.kind === "flag")!;
  out.push({ ...flag, x: colX[0], y: (contentH - nodeH) / 2, w: nodeW[0], h: nodeH });
  const visible = new Set(out.map((n) => n.id));
  const edges = graph.edges.filter((e) => visible.has(e.from) && visible.has(e.to));
  return { nodes: out, edges, width: colX[2] + nodeW[2] + pad, height: contentH };
}
