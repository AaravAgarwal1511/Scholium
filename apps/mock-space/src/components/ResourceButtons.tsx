import { Atom, Calculator, Sigma } from "lucide-react";
import { CALCULATOR_TAB, type PaperResources } from "@/lib/paperResources";

interface Props {
  resources: PaperResources;
  /** The panel's tab while it is open; null when it is closed. */
  open: string | null;
  /** Opens the panel on that tab, or closes it if it is already showing. */
  onToggle(key: string): void;
}

const circle = (on: boolean) =>
  `grid h-14 w-14 place-items-center rounded-full border shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
    on
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-foreground hover:bg-muted"
  }`;

/**
 * The paper's resources, one round button each, in the bottom-right corner where
 * they stay in reach without crowding the header: the printed sheet (a list of
 * formulas, the Periodic Table) when the paper has one, and the calculator.
 */
export default function ResourceButtons({ resources, open, onToggle }: Props) {
  const sheet = resources.items[0];
  const sheetOpen = open !== null && open !== CALCULATOR_TAB;
  // With one list per paper, the panel's tabs tell them apart; the button just names the kind.
  const sheetLabel = sheet?.title.replace(/ \(Paper \d+\)$/, "");
  const calcLabel =
    resources.calculator === "none" ? "Calculator (not allowed in this paper)" : "Calculator";

  return (
    <div className="fixed bottom-4 right-4 z-30 flex gap-3" data-testid="resource-buttons">
      {sheet && (
        <button
          type="button"
          aria-pressed={sheetOpen}
          aria-label={sheetLabel}
          title={sheetLabel}
          data-testid="open-sheet"
          onClick={() => onToggle(sheetOpen ? open : sheet.key)}
          className={circle(sheetOpen)}
        >
          {sheet.key.endsWith("periodic") ? <Atom size={24} aria-hidden /> : <Sigma size={24} aria-hidden />}
        </button>
      )}
      <button
        type="button"
        aria-pressed={open === CALCULATOR_TAB}
        aria-label={calcLabel}
        title={calcLabel}
        data-testid="open-calculator"
        onClick={() => onToggle(CALCULATOR_TAB)}
        className={`${circle(open === CALCULATOR_TAB)} ${resources.calculator === "none" ? "opacity-70" : ""}`}
      >
        <Calculator size={24} aria-hidden />
      </button>
    </div>
  );
}
