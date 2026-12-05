import { useMemo, useState } from "react";
import { Flag } from "lucide-react";
import { questionProgress, type AnswerState, type QuestionState } from "@/lib/progress";
import type { PlacedQuestion } from "@/lib/questionImages";

interface Props {
  placed: PlacedQuestion[];
  dpi: number;
  answers: AnswerState;
  flags: string[];
  locked: boolean;
  onJump(questionId: string): void;
  onToggleFlag(questionId: string): void;
}

type Filter = "all" | "todo" | "flagged";

const STATE_LABEL: Record<QuestionState, string> = {
  answered: "Answered",
  partial: "Partly answered",
  unanswered: "Not started",
};

/** A filled, half-filled or empty circle: readable without colour. */
function StateDot({ state }: { state: QuestionState }) {
  const ring = "hsl(var(--primary))";
  const style =
    state === "answered"
      ? { background: ring, borderColor: ring }
      : state === "partial"
        ? { background: `linear-gradient(to right, ${ring} 50%, transparent 50%)`, borderColor: ring }
        : { borderColor: "hsl(var(--muted-foreground) / 0.5)" };
  return <span aria-hidden className="block h-3 w-3 shrink-0 rounded-full border-2" style={style} />;
}

/**
 * Every question at a glance, down the side of the paper: whether it has been
 * attempted, partly attempted or not started, and whether it is flagged to come
 * back to. Click one to go to it. "Attempted" is presence only — Mock Space has
 * no mark scheme — see lib/progress.ts.
 */
export default function QuestionNavigator({
  placed,
  dpi,
  answers,
  flags,
  locked,
  onJump,
  onToggleFlag,
}: Props) {
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo(
    () => placed.map((q) => ({ q, progress: questionProgress(q, answers, dpi) })),
    [placed, answers, dpi],
  );
  const counts = useMemo(() => {
    const c = { answered: 0, partial: 0, unanswered: 0 };
    for (const r of rows) c[r.progress.state]++;
    return c;
  }, [rows]);

  const shown = rows.filter(({ q, progress }) =>
    filter === "flagged"
      ? flags.includes(q.id)
      : filter === "todo"
        ? progress.state !== "answered"
        : true,
  );

  const filters: [Filter, string, number][] = [
    ["all", "All", rows.length],
    ["todo", "To do", counts.partial + counts.unanswered],
    ["flagged", "Flagged", flags.filter((f) => placed.some((q) => q.id === f)).length],
  ];

  return (
    <nav aria-label="Questions" className="flex h-full flex-col text-sm">
      <div className="border-b border-border px-3 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Questions
        </p>
        <p className="mt-1 text-xs text-muted-foreground" data-testid="navigator-summary">
          <span className="font-semibold text-foreground">{counts.answered}</span> answered ·{" "}
          <span className="font-semibold text-foreground">{counts.partial}</span> partly ·{" "}
          <span className="font-semibold text-foreground">{counts.unanswered}</span> not started
        </p>
        <div role="group" aria-label="Show" className="mt-2 flex gap-1">
          {filters.map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`rounded-full px-2 py-0.5 text-xs font-medium transition-colors ${
                filter === key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {label} <span className="tabular-nums opacity-80">{n}</span>
            </button>
          ))}
        </div>
      </div>

      <ol className="flex-1 overflow-y-auto py-1">
        {shown.map(({ q, progress }) => {
          const flagged = flags.includes(q.id);
          const parts =
            progress.total > 1 ? `${progress.done}/${progress.total} parts` : STATE_LABEL[progress.state];
          return (
            <li key={q.id} className="group flex items-center pr-1">
              <button
                type="button"
                onClick={() => onJump(q.id)}
                data-testid={`nav-${q.id}`}
                data-state={progress.state}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-3 py-1.5 text-left hover:bg-muted"
              >
                <StateDot state={progress.state} />
                <span className="font-semibold tabular-nums">Q{q.number}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {q.mcq ? (progress.done ? "Chosen" : "Not chosen") : parts}
                </span>
                <span className="sr-only">
                  {STATE_LABEL[progress.state]}
                  {flagged ? ", flagged" : ""}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={flagged}
                aria-label={`Flag question ${q.number} for review`}
                disabled={locked}
                onClick={() => onToggleFlag(q.id)}
                className={`rounded p-1.5 transition-opacity disabled:cursor-default ${
                  flagged
                    ? ""
                    : "text-muted-foreground opacity-0 hover:bg-muted focus-visible:opacity-100 group-hover:opacity-60 disabled:hidden"
                }`}
                style={flagged ? { color: "hsl(var(--accent))" } : undefined}
              >
                <Flag size={13} fill={flagged ? "currentColor" : "none"} aria-hidden />
              </button>
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="px-3 py-4 text-xs text-muted-foreground">
            {filter === "flagged" ? "No flagged questions." : "Every question has an answer."}
          </li>
        )}
      </ol>
    </nav>
  );
}
