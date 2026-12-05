import {
  imageSlot,
  partSlot,
  supplementSlot,
  type Attempt,
  type PartKind,
} from "./model";
import type { PlacedQuestion } from "./questionImages";

export type QuestionState = "answered" | "partial" | "unanswered";

export interface QuestionProgress {
  state: QuestionState;
  /** Parts with something in them, of `total`. A multiple-choice question is one part. */
  done: number;
  total: number;
}

export type AnswerState = Pick<
  Attempt,
  "boxes" | "strokes" | "choices" | "supplements"
>;

/**
 * How far through a question the student is, for the question navigator.
 *
 * A part counts as attempted when it has typed text in its own sheet, or pen
 * strokes on the question image within its answer area — wherever the student
 * chose to answer it. Writing in a supplement can't be tied to one part, so on
 * its own it makes a question "partial", never "answered". This is presence
 * only: Mock Space has no mark scheme, and does not judge what was written.
 *
 * Strokes are stored in the image's model space (points, 72 per inch); answer
 * areas are in the image's pixels at the manifest's `dpi`.
 */
export function questionProgress(
  q: PlacedQuestion,
  a: AnswerState,
  dpi: number,
): QuestionProgress {
  if (q.mcq) {
    const done = a.choices[q.id] ? 1 : 0;
    return { state: done ? "answered" : "unanswered", done, total: 1 };
  }

  const ptPerPx = 72 / dpi;
  const strokesOn = (image: number) =>
    a.strokes.filter((s) => s.slot === imageSlot(q.id, image));
  const typedIn = (slot: string) =>
    a.boxes.some((b) => b.slot === slot && b.text.trim().length > 0);

  const supplementSlots = new Set(
    a.supplements
      .filter((s) => q.images.some((_, i) => s.after === imageSlot(q.id, i)))
      .map((s) => supplementSlot(s.id)),
  );
  const inSupplement =
    a.boxes.some(
      (b) => b.slot && supplementSlots.has(b.slot) && b.text.trim().length > 0,
    ) || a.strokes.some((s) => s.slot && supplementSlots.has(s.slot));

  let done = 0;
  let total = q.parts.length;
  if (total === 0) {
    // No parts detected: the whole question is one answer, wherever it is.
    total = 1;
    const any = q.images.some((_, i) => strokesOn(i).length > 0);
    done = any || inSupplement ? 1 : 0;
  } else {
    q.parts.forEach((p, i) => {
      const y0 = p.y0 * ptPerPx;
      const y1 = p.y1 * ptPerPx;
      const drawn = strokesOn(p.image).some((s) => {
        for (let k = 1; k < s.points.length; k += 2) {
          if (s.points[k] >= y0 && s.points[k] <= y1) return true;
        }
        return false;
      });
      if (drawn || typedIn(partSlot(q.id, i))) done++;
    });
  }

  const state: QuestionState =
    done === total
      ? "answered"
      : done > 0 || inSupplement
        ? "partial"
        : "unanswered";
  return { state, done, total };
}

/**
 * A question with the student's own choice of where each part is answered
 * applied over what detection decided. A part moved to a lined sheet gets lines
 * for its marks when the paper printed none to count.
 */
export function withPartKinds(
  q: PlacedQuestion,
  partKinds: Record<string, PartKind>,
): PlacedQuestion {
  if (q.mcq || q.parts.length === 0) return q;
  let changed = false;
  const parts = q.parts.map((p, i) => {
    const kind = partKinds[partSlot(q.id, i)];
    if (!kind || kind === p.kind) return p;
    changed = true;
    if (kind === "draw") return { ...p, kind };
    const forMarks = Math.min(12, Math.max(2, p.marks * 2));
    return { ...p, kind, lines: Math.max(p.lines, forMarks) };
  });
  return changed ? { ...q, parts } : q;
}
