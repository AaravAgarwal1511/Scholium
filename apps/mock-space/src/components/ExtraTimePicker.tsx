import { Hourglass } from "lucide-react";
import { EXTRA_TIME_OPTIONS, withExtraTime, type ExtraTimePct } from "@/lib/extraTime";

interface Props {
  value: ExtraTimePct;
  /** The paper's own length, to show the total; null while the minutes are invalid. */
  minutes: number | null;
  onChange(value: ExtraTimePct): void;
}

/** Extra time, as an access arrangement grants it — remembered on the account. */
export default function ExtraTimePicker({ value, minutes, onChange }: Props) {
  return (
    <fieldset className="mt-6">
      <legend className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Hourglass size={14} /> Extra time
      </legend>
      <div role="radiogroup" aria-label="Extra time" className="mt-2 flex gap-2">
        {EXTRA_TIME_OPTIONS.map((pct) => (
          <button
            key={pct}
            type="button"
            role="radio"
            aria-checked={value === pct}
            data-testid={`extra-${pct}`}
            onClick={() => onChange(pct)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              value === pct
                ? "border-primary bg-primary/10 text-primary"
                : "border-border hover:bg-muted"
            }`}
          >
            {pct === 0 ? "None" : `+${pct}%`}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground" data-testid="extra-total">
        {value > 0 && minutes !== null
          ? `${withExtraTime(minutes, value)} minutes in total. Remembered for your next paper.`
          : "If you have an access arrangement for extra time."}
      </p>
    </fieldset>
  );
}
