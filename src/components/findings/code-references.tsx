import { FileCode2, Info } from "lucide-react";
import type { CodeReference } from "@/types";
import { Badge } from "@/components/ui/badge";

/** Groups references by file, keeping the order the API returned. */
function groupByFile(references: CodeReference[]): Array<[string, CodeReference[]]> {
  const groups = new Map<string, CodeReference[]>();
  for (const ref of references) {
    const list = groups.get(ref.path) ?? [];
    list.push(ref);
    groups.set(ref.path, list);
  }
  return [...groups.entries()];
}

const KIND_LABEL: Record<NonNullable<CodeReference["kind"]>, string> = {
  direct: "Direct",
  dynamic: "Dynamic key",
  config: "Config",
  unresolved: "Unresolved mention",
};

/**
 * Code-style panel of file paths, line numbers and snippets. Only shows what
 * the API returned; if the reported count is higher than the references
 * included, that gap is stated rather than hidden.
 */
export function CodeReferences({
  references,
  referenceCount,
}: {
  references: CodeReference[];
  referenceCount: number;
}) {
  if (references.length === 0) {
    return (
      <div className="px-5 py-4 text-sm">
        <p className="font-medium text-fg">
          {referenceCount === 0
            ? "No references were found in this repository."
            : `The scanner reported ${referenceCount} reference${referenceCount === 1 ? "" : "s"}, but no details were returned.`}
        </p>
        <p className="mt-1 text-muted">
          A flag with no detected references may still be used through dynamically built keys, configuration
          files, other repositories or services, or SDK patterns the scanner does not recognise.
        </p>
      </div>
    );
  }

  const groups = groupByFile(references);
  return (
    <div className="space-y-3 p-4">
      {references.length < referenceCount && (
        <p className="flex items-start gap-1.5 rounded-md border border-line bg-surface-raised px-3 py-2 text-xs text-muted">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Showing {references.length} of {referenceCount} references. The backend returned details for{" "}
          {references.length} only.
        </p>
      )}
      {groups.map(([path, refs]) => (
        <figure key={path} className="overflow-hidden rounded-md border border-line bg-canvas">
          <figcaption className="flex items-center gap-2 border-b border-line bg-surface-raised px-3 py-2">
            <FileCode2 className="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg" title={path}>{path}</span>
            <span className="shrink-0 text-[11px] text-subtle tabular-nums">
              {refs.length} line{refs.length === 1 ? "" : "s"}
            </span>
          </figcaption>
          <div className="overflow-x-auto">
            <table className="w-full font-mono text-[12.5px] leading-relaxed">
              <tbody>
                {refs.map((r, i) => (
                  <tr key={`${r.line}-${i}`} className="align-top">
                    <td className="w-12 border-r border-line px-3 py-1 text-right text-subtle select-none tabular-nums">
                      {r.line === null ? <span title="Line not reported by the scanner">—</span> : <><span className="sr-only">Line </span>{r.line}</>}
                    </td>
                    <td className="px-3 py-1 whitespace-pre text-fg">
                      {r.snippet ?? (
                        <span className="font-sans text-xs text-subtle">
                          Source line not returned by the backend
                          {r.sdkMethod && <> · <span className="font-mono">{r.sdkMethod}()</span></>}
                          {r.column !== undefined && <> · column {r.column}</>}
                        </span>
                      )}
                    </td>
                    <td className="w-px px-3 py-1 text-right whitespace-nowrap">
                      <span className="inline-flex gap-1.5">
                        {r.evidenceId && <Badge tone="neutral"><span className="sr-only">Evidence </span>{r.evidenceId}</Badge>}
                        {r.kind && r.kind !== "direct" && (
                          <Badge tone="inconclusive">{KIND_LABEL[r.kind]}</Badge>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      ))}
    </div>
  );
}
