"use client";

import Link from "next/link";
import {
  Braces,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FlagTriangleRight,
  FlaskConical,
  Info,
  List,
  Maximize2,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, apiMode } from "@/lib/api";
import { buildReferenceGraph, layoutGraph, type GraphNode, type LaidOutNode } from "@/lib/intelligence/graph";
import { isServerPath } from "@/lib/intelligence/references";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { findingHref, proposalHref } from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import type { CodeReference, FindingDetail } from "@/types";
import { StatusBadge } from "@/components/findings/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";

const LARGE_GRAPH = 60;
const CONTEXT_LABEL: Record<NonNullable<CodeReference["context"]>, string> = {
  condition: "Condition (if / ternary)",
  call: "Flag read",
  import: "Import",
  comment: "Comment",
  test: "Test",
  other: "Other usage",
};
const KIND_LABEL: Record<NonNullable<CodeReference["kind"]>, string> = { direct: "Direct (literal key)", dynamic: "Dynamic (runtime-built key)", config: "Config", unresolved: "Unresolved mention (not a supported SDK read)" };

// Small-screen detection without setState-in-effect.
const mq = "(max-width: 639px)";
const subscribeMq = (cb: () => void) => {
  const m = window.matchMedia(mq);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const useIsSmall = () => useSyncExternalStore(subscribeMq, () => window.matchMedia(mq).matches, () => false);

const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

interface View { x: number; y: number; k: number }

function nodeStyle(n: GraphNode, state: "normal" | "selected" | "dim" | "match") {
  const base =
    n.kind === "flag" ? "fill-accent-strong stroke-accent" :
    n.kind === "file" ? (n.isTest ? "fill-surface-raised stroke-inconclusive" : "fill-surface-raised stroke-line-strong") :
    n.kind === "symbol" ? "fill-surface stroke-accent/50" : "fill-surface stroke-line-strong";
  return cn(base, state === "selected" && "stroke-accent [stroke-width:2.5]", state === "selected" && n.kind !== "flag" && "fill-accent-muted", state === "match" && "stroke-stale [stroke-width:2]");
}

export function DependencyDetective({ finding }: { finding: FindingDetail }) {
  const graph = useMemo(() => buildReferenceGraph(finding), [finding]);
  const leafCount = graph.nodes.filter((n) => n.kind === "symbol" || n.kind === "reference").length;
  const isSmall = useIsSmall();
  const [viewChoice, setViewChoice] = useState<"graph" | "list" | null>(null);
  const view = viewChoice ?? (isSmall || leafCount > LARGE_GRAPH ? "list" : "graph");
  const [selectedId, setSelectedId] = useState("flag");
  const blockedIds = useMemo(() => {
    const cited = new Set((finding.blockers ?? []).flatMap((b) => b.citations));
    return new Set(graph.nodes.filter((n) => n.kind !== "flag" && n.refs.some((r) => r.evidenceId && cited.has(r.evidenceId))).map((n) => n.id));
  }, [finding.blockers, graph]);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const searchId = useId();

  // Proposal files, for "view in diff" links.
  const proposalId = finding.latestProposalId;
  const proposal = useApiQuery(proposalId ? `proposal:${proposalId}` : null, () => api.getProposal(proposalId as string));
  const diffHref = (path: string) => {
    const p = proposal.data;
    if (!p) return null;
    const i = p.files.findIndex((f) => f.path === path);
    return i < 0 ? null : `${proposalHref(p.id)}#file-${i + 1}`;
  };

  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => new Set(q ? graph.nodes.filter((n) => n.kind !== "flag" && `${n.label} ${n.path ?? ""}`.toLowerCase().includes(q)).map((n) => n.id) : []),
    [graph, q],
  );
  const selected = graph.nodes.find((n) => n.id === selectedId) ?? graph.nodes[0];
  const focusFileId = selected.kind === "file" ? selected.id : selected.fileId;

  const toggleCollapsed = (fileId: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  const fileIds = graph.nodes.filter((n) => n.kind === "file").map((n) => n.id);

  if (graph.meta.files === 0) {
    return (
      <Card>
        <Header graph={graph} finding={finding} />
        <EmptyState
          icon={<Network className="size-6" />}
          title="No code references to map"
          description={
            finding.referenceCount > 0
              ? `The scanner reported ${finding.referenceCount} reference(s) but returned no details, so there is nothing to draw.`
              : "The scanner found no references in this repository. The flag may still be used through runtime-built keys, configuration, other services or unsupported SDK patterns."
          }
        />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <Header graph={graph} finding={finding} />

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <div role="group" aria-label="View" className="flex rounded-md border border-line-strong p-0.5">
          {(["graph", "list"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setViewChoice(v)}
              className={cn("flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium", view === v ? "bg-accent-muted text-fg" : "text-muted hover:text-fg")}
            >
              {v === "graph" ? <Network className="size-3.5" aria-hidden="true" /> : <List className="size-3.5" aria-hidden="true" />}
              {v === "graph" ? "Graph" : "List"}
            </button>
          ))}
        </div>
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <label htmlFor={searchId} className="sr-only">Search files and functions</label>
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files or functions"
            className="h-8 w-full rounded-md border border-line-strong bg-canvas pr-7 pl-8 text-xs text-fg placeholder:text-subtle focus-visible:border-accent [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-subtle hover:text-fg">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {q && <span className="text-xs text-muted" aria-live="polite">{matches.size} match{matches.size === 1 ? "" : "es"}</span>}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set())} disabled={collapsed.size === 0}>Expand all</Button>
          <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set(fileIds))} disabled={collapsed.size === fileIds.length}>Collapse all</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 border-line xl:border-r">
          {view === "graph" ? (
            <GraphCanvas
              graph={graph}
              collapsed={collapsed}
              selectedId={selected.id}
              focusFileId={focusFileId}
              matches={matches}
              blocked={blockedIds}
              onSelect={setSelectedId}
              onToggle={toggleCollapsed}
            />
          ) : (
            <ListView graph={graph} collapsed={collapsed} selectedId={selected.id} matches={matches} query={q} onSelect={setSelectedId} onToggle={toggleCollapsed} />
          )}
          <Legend blockers={blockedIds.size > 0} />
        </div>
        <DetailPanel
          node={selected}
          graph={graph}
          finding={finding}
          collapsed={collapsed}
          onToggle={toggleCollapsed}
          onSelect={setSelectedId}
          diffHref={diffHref}
        />
      </div>
    </Card>
  );
}

function Header({ graph, finding }: { graph: ReturnType<typeof buildReferenceGraph>; finding: FindingDetail }) {
  const m = graph.meta;
  return (
    <div className="space-y-2 border-b border-line px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Network className="size-4 text-accent" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-fg">Dependency Detective</h2>
        <Badge tone="neutral">Direct-reference map</Badge>
        {apiMode === "mock" && <Badge tone="stale">Demo data</Badge>}
        <span className="ml-auto text-xs text-muted tabular-nums">
          {m.files} file{m.files === 1 ? "" : "s"} · {m.references} reference{m.references === 1 ? "" : "s"}
          {m.hasSymbols && ` · ${graph.nodes.filter((n) => n.kind === "symbol").length} functions/components`}
          {m.testFiles > 0 && ` · ${m.testFiles} test file${m.testFiles === 1 ? "" : "s"}`}
        </span>
      </div>
      <p className="text-xs text-subtle">
        Built from the scanner&apos;s direct references to <span className="font-mono">{finding.flagKey}</span>. Indirect dependencies (callers of these
        functions, other services) are not analysed, so this is not a complete dependency graph.
        {!m.hasSymbols && m.files > 0 && " The scanner did not report enclosing functions, so references are shown by line."}
      </p>
      {(m.incomplete || m.duplicatesRemoved > 0 || m.missingLines > 0 || m.dynamic > 0) && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stale">
          {m.incomplete && <li className="flex items-center gap-1"><TriangleAlert className="size-3.5" aria-hidden="true" />Showing {m.references} of {m.reportedCount} reported references (details for the rest were not returned)</li>}
          {m.dynamic > 0 && <li className="flex items-center gap-1"><TriangleAlert className="size-3.5" aria-hidden="true" />{m.dynamic} reference(s) use a runtime-built key</li>}
          {m.duplicatesRemoved > 0 && <li className="flex items-center gap-1"><Info className="size-3.5" aria-hidden="true" />{m.duplicatesRemoved} duplicate reference(s) merged</li>}
          {m.missingLines > 0 && <li className="flex items-center gap-1"><Info className="size-3.5" aria-hidden="true" />{m.missingLines} reference(s) without a line number</li>}
        </ul>
      )}
    </div>
  );
}

function GraphCanvas({
  graph,
  collapsed,
  selectedId,
  focusFileId,
  matches,
  blocked,
  onSelect,
  onToggle,
}: {
  graph: ReturnType<typeof buildReferenceGraph>;
  collapsed: ReadonlySet<string>;
  selectedId: string;
  focusFileId: string | undefined;
  matches: Set<string>;
  /** Nodes whose references a backend blocker cites (Person A's data only). */
  blocked: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (fileId: string) => void;
}) {
  const layout = useMemo(() => layoutGraph(graph, collapsed), [graph, collapsed]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [userView, setUserView] = useState<View | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const height = Math.min(Math.max(layout.height, 320), 560);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useMemo<View>(() => {
    if (!size.w) return { x: 0, y: 0, k: 1 };
    // Keep a left gutter free for the zoom controls so they never cover a node.
    const gutter = 56;
    const avail = Math.max(size.w - gutter - 16, 1);
    const k = Math.min(avail / layout.width, size.h / layout.height, 1.15);
    return { x: gutter + (avail - layout.width * k) / 2, y: (size.h - layout.height * k) / 2, k };
  }, [size, layout]);
  const v = userView ?? fit;

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setUserView((prev) => {
      const cur = prev ?? fit;
      const k = Math.min(Math.max(cur.k * factor, 0.3), 2.5);
      const r = k / cur.k;
      return { k, x: cx - (cx - cur.x) * r, y: cy - (cy - cur.y) * r };
    });
  }, [fit]);

  // Non-passive wheel listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const stateOf = (n: LaidOutNode): "normal" | "selected" | "dim" | "match" => {
    if (n.id === selectedId) return "selected";
    if (matches.size) return matches.has(n.id) ? "match" : "dim";
    if (focusFileId && n.kind !== "flag" && n.id !== focusFileId && n.fileId !== focusFileId) return "dim";
    return "normal";
  };

  return (
    <div className="relative">
      <div
        ref={wrapRef}
        style={{ height }}
        className="relative cursor-grab touch-none overflow-hidden bg-canvas active:cursor-grabbing"
        onPointerDown={(e) => {
          if ((e.target as Element).closest("[data-node], button")) return;
          drag.current = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y, moved: false };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          d.moved = true;
          setUserView({ k: v.k, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        <svg width="100%" height="100%" role="group" aria-label="Dependency graph. Use Tab to move between nodes and Enter to select.">
          <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>
            {layout.edges.map((e) => {
              const a = byId.get(e.from)!;
              const b = byId.get(e.to)!;
              const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
              const dim = stateOf(b) === "dim";
              const sel = byId.get(selectedId);
              const onPath =
                selectedId !== "flag" &&
                (e.to === selectedId || (sel?.fileId !== undefined && e.to === sel.fileId) || (sel?.kind === "file" && e.from === selectedId));
              return (
                <path
                  key={`${e.from}>${e.to}`}
                  d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`}
                  fill="none"
                  className={cn(
                    "transition-opacity",
                    e.dynamic ? "stroke-stale [stroke-dasharray:5_4]" : e.context === "condition" ? "stroke-accent/70" : "stroke-line-strong",
                    dim && "opacity-25",
                    onPath && !e.dynamic && "stroke-accent",
                  )}
                  strokeWidth={onPath ? 2.75 : e.context === "condition" ? 2 : 1.5}
                  data-path={onPath ? "selected" : undefined}
                />
              );
            })}
            {layout.nodes.map((n) => {
              const st = stateOf(n);
              const chars = Math.floor((n.w - (n.kind === "file" ? 46 : 28)) / 6.6);
              const isCollapsed = n.kind === "file" && collapsed.has(n.id);
              const childCount = n.kind === "file" ? graph.nodes.filter((x) => x.fileId === n.id).length : 0;
              return (
                <g
                  key={n.id}
                  data-node={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.kind === "flag" ? "Flag" : n.kind === "file" ? (n.isTest ? "Test file" : "File") : n.kind === "symbol" ? "Function or component" : "Reference"} ${n.kind === "file" ? n.path : n.label}${blocked.has(n.id) ? ", cited by a backend blocker" : ""}${n.id === selectedId ? ", selected" : ""}`}
                  aria-pressed={n.id === selectedId}
                  transform={`translate(${n.x} ${n.y})`}
                  onClick={() => onSelect(n.id)}
                  onDoubleClick={() => n.kind === "file" && onToggle(n.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(n.id); }
                  }}
                  className={cn("cursor-pointer outline-none transition-opacity focus-visible:[&>rect]:stroke-accent", st === "dim" && "opacity-35")}
                >
                  <title>{n.kind === "file" ? n.path : n.label}</title>
                  <rect width={n.w} height={n.h} rx={n.kind === "flag" ? 17 : 6} className={nodeStyle(n, st)} strokeWidth={1.25} />
                  <text x={12} y={n.h / 2 + 4} className={cn("text-[12px]", n.kind === "flag" ? "fill-white font-semibold" : "fill-fg", n.kind !== "reference" && "font-mono")}>
                    {truncate(n.label, chars)}
                  </text>
                  {blocked.has(n.id) && (
                    <g transform={`translate(${n.w - (n.kind === "file" ? 30 : 13)} ${n.h / 2})`} data-blocked="true">
                      <circle r={7} className="fill-danger-muted stroke-danger" strokeWidth={1.25} />
                      <text y={3.5} textAnchor="middle" className="fill-danger text-[10px] font-bold">!</text>
                    </g>
                  )}
                  {n.kind === "file" && (
                    <text x={n.w - 12} y={n.h / 2 + 4} textAnchor="end" className="fill-subtle text-[11px]">
                      {isCollapsed ? `+${childCount}` : n.refs.length}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        <div className="absolute top-2 left-2 flex flex-col gap-1 rounded-md border border-line bg-surface/90 p-1 backdrop-blur">
          <IconBtn label="Zoom in" onClick={() => zoomAt(1.2, size.w / 2, size.h / 2)}><Plus className="size-3.5" /></IconBtn>
          <IconBtn label="Zoom out" onClick={() => zoomAt(1 / 1.2, size.w / 2, size.h / 2)}><Minus className="size-3.5" /></IconBtn>
          <IconBtn label="Fit graph" onClick={() => setUserView(null)}><Maximize2 className="size-3.5" /></IconBtn>
          <IconBtn label="Reset graph" onClick={() => { setUserView(null); onSelect("flag"); }}><RotateCcw className="size-3.5" /></IconBtn>
        </div>
      </div>
      <p className="border-t border-line px-4 py-1.5 text-[11px] text-subtle">Drag to pan, scroll or use the buttons to zoom, double-click a file to collapse it.</p>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="rounded p-1.5 text-muted hover:bg-surface-hover hover:text-fg">
      {children}
    </button>
  );
}

function Legend({ blockers = false }: { blockers?: boolean }) {
  const item = (swatch: ReactNode, label: string) => (
    <li className="flex items-center gap-1.5">{swatch}<span>{label}</span></li>
  );
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line px-4 py-2 text-[11px] text-muted" aria-label="Legend">
      {item(<span className="size-3 rounded-full bg-accent-strong" />, "Flag")}
      {item(<span className="size-3 rounded-sm border border-line-strong bg-surface-raised" />, "File")}
      {item(<span className="size-3 rounded-sm border border-inconclusive bg-surface-raised" />, "Test file (by name)")}
      {item(<span className="size-3 rounded-sm border border-accent/50 bg-surface" />, "Function / component")}
      {item(<span className="h-0.5 w-4 bg-accent/70" />, "Condition")}
      {item(<span className="h-0 w-4 border-t-2 border-dashed border-stale" />, "Runtime-built key")}
      {item(<span className="h-0.5 w-4 bg-accent" />, "Selected path")}
      {blockers && item(<span className="flex size-3.5 items-center justify-center rounded-full border border-danger bg-danger-muted text-[9px] font-bold text-danger">!</span>, "Cited by a backend blocker")}
    </ul>
  );
}

function ListView({
  graph,
  collapsed,
  selectedId,
  matches,
  query,
  onSelect,
  onToggle,
}: {
  graph: ReturnType<typeof buildReferenceGraph>;
  collapsed: ReadonlySet<string>;
  selectedId: string;
  matches: Set<string>;
  query: string;
  onSelect: (id: string) => void;
  onToggle: (fileId: string) => void;
}) {
  const files = graph.nodes.filter((n) => n.kind === "file");
  const visible = (n: GraphNode) => !query || matches.has(n.id) || graph.nodes.some((c) => c.fileId === n.id && matches.has(c.id));
  const shown = files.filter(visible);
  return (
    <ul className="max-h-[560px] divide-y divide-line overflow-y-auto" aria-label="References by file">
      <li>
        <button type="button" onClick={() => onSelect("flag")} aria-pressed={selectedId === "flag"} className={cn("flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm", selectedId === "flag" ? "bg-accent-muted/60" : "hover:bg-surface-raised")}>
          <FlagTriangleRight className="size-4 text-accent" aria-hidden="true" />
          <span className="font-mono font-medium text-fg">{graph.nodes[0].label}</span>
        </button>
      </li>
      {shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No files or functions match “{query}”.</li>}
      {shown.map((f) => {
        const children = graph.nodes.filter((c) => c.fileId === f.id && (!query || matches.has(c.id) || matches.has(f.id)));
        const isOpen = !collapsed.has(f.id);
        return (
          <li key={f.id}>
            <div className={cn("flex items-center gap-1 pr-4", selectedId === f.id ? "bg-accent-muted/60" : "hover:bg-surface-raised")}>
              <button type="button" aria-label={isOpen ? `Collapse ${f.path}` : `Expand ${f.path}`} aria-expanded={isOpen} onClick={() => onToggle(f.id)} className="py-2.5 pl-3 text-subtle hover:text-fg">
                {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              </button>
              <button type="button" onClick={() => onSelect(f.id)} aria-pressed={selectedId === f.id} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left">
                {f.isTest ? <FlaskConical className="size-4 shrink-0 text-inconclusive" aria-hidden="true" /> : <FileCode2 className="size-4 shrink-0 text-subtle" aria-hidden="true" />}
                <span className={cn("min-w-0 flex-1 truncate font-mono text-[13px]", matches.has(f.id) ? "text-stale" : "text-fg")} title={f.path}>{f.path}</span>
                <span className="shrink-0 text-xs text-subtle tabular-nums">{f.refs.length}</span>
              </button>
            </div>
            {isOpen && (
              <ul className="pb-1">
                {children.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => onSelect(c.id)} aria-pressed={selectedId === c.id} className={cn("flex w-full items-center gap-2 py-1.5 pr-4 pl-12 text-left text-xs", selectedId === c.id ? "bg-accent-muted/60" : "hover:bg-surface-raised")}>
                      <Braces className="size-3.5 shrink-0 text-accent/70" aria-hidden="true" />
                      <span className={cn("min-w-0 flex-1 truncate", c.kind === "symbol" && "font-mono", matches.has(c.id) ? "text-stale" : "text-fg")}>{c.label}</span>
                      <span className="shrink-0 text-subtle tabular-nums">{c.refs.map((r) => (r.line === null ? "?" : `L${r.line}`)).join(", ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium tracking-wider text-subtle uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm break-words text-fg">{children}</dd>
    </div>
  );
}

function DetailPanel({
  node,
  graph,
  finding,
  collapsed,
  onToggle,
  onSelect,
  diffHref,
}: {
  node: GraphNode;
  graph: ReturnType<typeof buildReferenceGraph>;
  finding: FindingDetail;
  collapsed: ReadonlySet<string>;
  onToggle: (fileId: string) => void;
  onSelect: (id: string) => void;
  diffHref: (path: string) => string | null;
}) {
  const unknown = <span className="text-subtle">Not reported by the scanner</span>;
  return (
    <aside aria-label="Selection details" aria-live="polite" className="border-t border-line bg-surface-raised/40 p-4 xl:border-t-0">
      {node.kind === "flag" ? (
        <dl className="space-y-3">
          <Row label="Feature flag"><span className="font-mono">{node.label}</span></Row>
          <Row label="Classification"><StatusBadge status={finding.status} /></Row>
          <Row label="Reach">{graph.meta.files} file(s), {graph.meta.references} reference(s){graph.meta.incomplete && ` (scanner reported ${graph.meta.reportedCount})`}</Row>
          <Row label="Files">
            <ul className="space-y-0.5">
              {graph.nodes.filter((n) => n.kind === "file").map((f) => (
                <li key={f.id}><button type="button" onClick={() => onSelect(f.id)} className="max-w-full truncate text-left font-mono text-xs text-accent hover:text-fg">{f.path}</button></li>
              ))}
            </ul>
          </Row>
          <p className="text-xs text-subtle">Select a file or function in the graph to inspect its references.</p>
        </dl>
      ) : node.kind === "file" ? (
        <dl className="space-y-3">
          <Row label={node.isTest ? "Test file" : "File"}><span className="font-mono text-[13px]">{node.path}</span></Row>
          <Row label="References">{node.refs.length}</Row>
          <Row label="Flags">
            <span className="flex flex-wrap gap-1.5">
              {node.isTest && <Badge tone="inconclusive">Test (by file name)</Badge>}
              {isServerPath(node.path!) && <Badge tone="danger">Server-side (by path)</Badge>}
              {node.refs.some((r) => r.kind === "dynamic") && <Badge tone="stale">Runtime-built key</Badge>}
              {!node.isTest && !isServerPath(node.path!) && !node.refs.some((r) => r.kind === "dynamic") && <span className="text-subtle">None</span>}
            </span>
          </Row>
          <Row label={graph.meta.hasSymbols ? "Functions / components" : "Lines"}>
            <ul className="space-y-0.5">
              {graph.nodes.filter((c) => c.fileId === node.id).map((c) => (
                <li key={c.id}><button type="button" onClick={() => onSelect(c.id)} className="text-left font-mono text-xs text-accent hover:text-fg">{c.label}</button></li>
              ))}
            </ul>
          </Row>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={() => onToggle(node.id)}>{collapsed.has(node.id) ? "Expand in graph" : "Collapse in graph"}</Button>
            {diffHref(node.path!) && <Link href={diffHref(node.path!)!} className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium text-accent hover:bg-surface-hover">View in proposal diff</Link>}
          </div>
        </dl>
      ) : (
        <dl className="space-y-3">
          <Row label="File"><button type="button" onClick={() => onSelect(node.fileId!)} className="text-left font-mono text-[13px] text-accent hover:text-fg">{node.path}</button></Row>
          <Row label="Function / component">
            {node.symbol === undefined ? unknown : node.symbol === null ? <span className="text-muted">Module scope (outside any function)</span> : <span className="font-mono">{node.symbol}</span>}
          </Row>
          <Row label={node.refs.length > 1 ? "Lines" : "Line"}>{node.refs.map((r) => (r.line === null ? "unknown" : r.line)).join(", ")}</Row>
          <Row label="Reference type">{[...new Set(node.refs.map((r) => (r.kind ? KIND_LABEL[r.kind] : "Not reported")))].join(", ")}</Row>
          <Row label="Usage">{[...new Set(node.refs.map((r) => (r.context ? CONTEXT_LABEL[r.context] : "Not reported")))].join(", ")}</Row>
          {node.refs.some((r) => r.evidenceId) && (
            <Row label="Backend evidence">
              <ul className="space-y-1">
                {node.refs.filter((r) => r.evidenceId).map((r) => (
                  <li key={r.evidenceId} className="text-xs text-muted">
                    <span className="font-mono text-fg">{r.evidenceId}</span>
                    {r.sdkMethod && <> · <span className="font-mono">{r.sdkMethod}()</span></>}
                    {r.column !== undefined && <> · column {r.column}</>}
                    {r.patchSupported !== undefined && <> · {r.patchSupported ? "the backend can patch this site" : "needs a manual edit"}</>}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          <Row label="Why it matters">
            <ul className="space-y-1" data-testid="reference-why">
              {whyItMatters(node).map((w) => <li key={w} className="text-xs text-muted">{w}</li>)}
            </ul>
            <Link href={`${findingHref(finding.id)}?tab=risk`} replace scroll={false} className="mt-1 inline-block text-xs font-medium text-accent hover:text-fg">See how this feeds the Risk preview →</Link>
          </Row>
          {(() => {
            const ids = new Set(node.refs.map((r) => r.evidenceId).filter(Boolean));
            const cited = (finding.blockers ?? []).filter((b) => b.citations.some((c) => ids.has(c)));
            return cited.length > 0 ? (
              <Row label="Blocks the cleanup">
                <ul className="space-y-1" data-testid="reference-blockers">{cited.map((b, i) => <li key={i} className="text-xs text-stale">{b.text}</li>)}</ul>
              </Row>
            ) : null;
          })()}
          <Row label="Source evidence">
            <div className="space-y-1.5">
              {node.refs.map((r, i) => (
                <pre key={i} className="overflow-x-auto rounded border border-line bg-canvas px-2 py-1.5 font-mono text-[11.5px] text-fg"><span className="mr-2 text-subtle select-none">{r.line ?? "?"}</span>{r.snippet ?? <span className="font-sans text-subtle">Source line not returned by the backend{r.evidenceId ? ` · evidence ${r.evidenceId}` : ""}{r.sdkMethod ? ` · ${r.sdkMethod}()` : ""}</span>}</pre>
              ))}
            </div>
          </Row>
          {diffHref(node.path!) && <Link href={diffHref(node.path!)!} className="inline-flex text-xs font-medium text-accent hover:text-fg">View this file in the proposal diff →</Link>}
        </dl>
      )}
    </aside>
  );
}

/** Plain-language consequences of one reference, using the same signals as the Risk preview. */
function whyItMatters(node: GraphNode): string[] {
  const out: string[] = [];
  const refs = node.refs;
  if (node.path && isServerPath(node.path)) out.push("Server-side code (by path): a mistake here affects every request. Rated High in the Risk preview.");
  if (refs.some((r) => r.context === "condition")) out.push("Inside a condition: cleanup deletes one branch, and the kept branch must match today's behaviour.");
  if (refs.some((r) => r.kind === "dynamic")) out.push("Runtime-built key: the scanner can't tell which flag it reads, so it must be checked by hand. Rated High.");
  if (refs.some((r) => r.kind === "unresolved")) out.push("A mention outside a supported SDK call: inspect it manually.");
  if (node.isTest) out.push("Test reference (judged by file name): update it together with the cleanup.");
  if (refs.some((r) => r.patchSupported === false)) out.push("The backend cannot patch this site automatically: it needs a manual edit.");
  if (refs.some((r) => r.patchSupported === true)) out.push("The backend can patch this site in a proposal you review.");
  if (out.length === 0) out.push("A direct reference: removing the flag changes this code.");
  return out;
}
