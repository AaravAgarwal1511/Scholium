import type { Letter } from "@/lib/mcq";

const LETTERS: Letter[] = ["A", "B", "C", "D"];

interface Props {
  questionNumber: number;
  /** null = not answered yet. */
  choice: Letter | null;
  locked: boolean;
  scale: number;
  onChoose(letter: Letter): void;
}

/**
 * A multiple-choice question's answer on the question canvas. Nothing is
 * revealed — there is no mark scheme in Mock Space — so, as on a paper answer
 * sheet, a choice may be changed until the clock stops.
 */
export default function ChoiceButtons({
  questionNumber,
  choice,
  locked,
  scale,
  onChoose,
}: Props) {
  const size = 40 * scale;
  return (
    <div
      role="radiogroup"
      aria-label={`Answer to question ${questionNumber}`}
      className="flex items-center gap-2"
    >
      {LETTERS.map((letter) => {
        const chosen = choice === letter;
        return (
          <button
            key={letter}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-label={`Option ${letter}`}
            data-testid={`choice-${letter}`}
            disabled={locked}
            onClick={() => onChoose(letter)}
            className={`grid place-items-center rounded-full border-2 font-bold transition-colors disabled:cursor-not-allowed ${
              chosen
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground enabled:hover:border-primary enabled:hover:bg-primary/5"
            }`}
            style={{
              width: size,
              height: size,
              fontSize: Math.max(12, 16 * scale),
            }}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
}
