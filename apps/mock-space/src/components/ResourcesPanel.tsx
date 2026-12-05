import { useState } from "react";
import { Calculator as CalcIcon, Maximize2, Minimize2, X } from "lucide-react";
import Calculator from "@/components/Calculator";
import { CALCULATOR_TAB, type PaperResources } from "@/lib/paperResources";

interface Props {
  resources: PaperResources;
  /** The tab on show: a printed item's key, or CALCULATOR_TAB. */
  active: string;
  onActiveChange(key: string): void;
  /** The top edge the panel must stay under: the attempt's sticky header. */
  top: number;
  onClose(): void;
}

/**
 * What the student may use during the paper, in a card floating above the
 * resource buttons in the bottom-right corner: the material the paper itself
 * prints (a list of formulas, the Periodic Table) and, where the paper allows
 * one, a calculator. Where it does not, the panel says so rather than offering one.
 */
export default function ResourcesPanel({ resources, active, onActiveChange, top, onClose }: Props) {
  const { items, calculator } = resources;
  const tabs = [
    ...items.map((i) => ({ key: i.key, label: i.title })),
    { key: CALCULATOR_TAB, label: "Calculator" },
  ];
  // A landscape sheet (the Periodic Table) is unreadable in a narrow panel.
  const [wide, setWide] = useState(() => !!items[0] && items[0].width > items[0].height);
  const item = items.find((i) => i.key === active);
  const width = !item
    ? "min(400px, calc(100vw - 32px))"
    : wide
      ? "min(1100px, calc(100vw - 32px))"
      : "min(440px, calc(100vw - 32px))";

  return (
    <aside
      aria-label="Resources"
      data-testid="resources-panel"
      className="fixed bottom-24 right-4 z-30 flex flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"
      style={{ maxHeight: `calc(100vh - ${top + 16}px - 6rem)`, width }}
    >
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        <div role="tablist" aria-label="Resources" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`res-tab-${t.key}`}
              aria-selected={active === t.key}
              aria-controls={`res-panel-${t.key}`}
              onClick={() => onActiveChange(t.key)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                active === t.key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {item && (
          <button
            type="button"
            aria-label={wide ? "Make the panel narrower" : "Make the panel wider"}
            title={wide ? "Narrower" : "Wider"}
            onClick={() => setWide((w) => !w)}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {wide ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        )}
        <button
          type="button"
          aria-label="Close resources"
          onClick={onClose}
          className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {items.map((i) => (
          <div
            key={i.key}
            role="tabpanel"
            id={`res-panel-${i.key}`}
            aria-labelledby={`res-tab-${i.key}`}
            hidden={active !== i.key}
          >
            <img
              src={i.src}
              alt={i.title}
              width={i.width}
              height={i.height}
              draggable={false}
              className="h-auto w-full select-none rounded border border-border bg-white"
            />
            <p className="mt-2 text-xs text-muted-foreground">As printed in the question paper.</p>
          </div>
        ))}

        {/* Kept mounted while hidden, so a calculation survives a look at the formulas. */}
        <div
          role="tabpanel"
          id={`res-panel-${CALCULATOR_TAB}`}
          aria-labelledby={`res-tab-${CALCULATOR_TAB}`}
          hidden={active !== CALCULATOR_TAB}
        >
          {calculator === "none" ? (
            <div className="grid place-items-center gap-2 py-12 text-center">
              <CalcIcon size={28} className="text-muted-foreground" aria-hidden />
              <p className="text-sm font-semibold">Calculators must not be used in this paper.</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                That is the paper&rsquo;s own rule, so Mock Space doesn&rsquo;t offer one here.
              </p>
            </div>
          ) : (
            <>
              {calculator === "graphic" && (
                <p className="mb-3 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  This paper expects a graphic display calculator. This one is scientific: it
                  can&rsquo;t draw graphs.
                </p>
              )}
              <Calculator />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
