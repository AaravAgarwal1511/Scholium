import { addStrike, wordAt, type Range } from "./textLayout";
import type { PageGeometry } from "./pdfRender";
import type { Letter, McqState } from "./mcq";

export interface AnswerBox {
  id: string;
  /** 0-based page index. */
  page: number;
  /** Top-left corner, model space (PDF points from the page's top-left). */
  xPt: number;
  yPt: number;
  /** Text column width in points. Height is derived from the wrapped line count. */
  wPt: number;
  fontSizePt: number;
  text: string;
  /** Sorted, merged, half-open. Strikes are permanent, so this only ever grows. */
  struck: Range[];
  /** `text[0..commitIndex)` is frozen: backspace can never reach it. */
  commitIndex: number;
  /**
   * On a question-paper attempt, the sub-part this box answers (`partSlot`). Its
   * place is then fixed by the question canvas, beside that sub-part; `page`,
   * `xPt` and `yPt` are unused. Absent for a box placed freely on a PDF page.
   */
  slot?: string;
}

export interface Stroke {
  id: string;
  page: number;
  /** Flat `[x0, y0, x1, y1, …]` in model space. */
  points: number[];
  widthPt: number;
  /**
   * On a question-paper attempt, the question image drawn on (`imageSlot`), with
   * `points` in that image's own space; `page` is unused. Absent on a PDF page.
   */
  slot?: string;
}

export type TimerState = "idle" | "running" | "paused" | "expired";

export interface Timer {
  durationMs: number;
  /** Absolute epoch ms. Set only while running — see useTimer(). */
  deadlineAt: number | null;
  /** Meaningful only while paused or idle. */
  remainingMs: number;
  state: TimerState;
  /**
   * Extra time granted on top of the paper's own length, in percent (25 for
   * +25%) — already included in `durationMs`; kept to say so on the clock.
   */
  extraPct?: number;
}

export interface Attempt {
  id: string;
  /** null only for the signed-out /demo attempt, which is never stored. */
  userId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
  pages: PageGeometry[];
  boxes: AnswerBox[];
  strokes: Stroke[];
  timer: Timer;
  /**
   * Set only for an MCQ attempt (see openPaper.ts / mcq.ts) — its presence is
   * the single branch AttemptPage and ExportPage use to choose the
   * click-through runner and score summary over the ordinary PDF workspace
   * and export. A written attempt's boxes/strokes are otherwise untouched.
   */
  mcq: McqState | null;
  /**
   * The paper as question ids — how every attempt started from Past Papers is
   * stored. Each question is shown as its own image on the question canvas
   * (QuestionCanvas.tsx); nothing is uploaded. null for a legacy attempt whose
   * PDF lives in mock-space-papers, and for the /demo attempt.
   */
  paper: QuestionPaper | null;
  /**
   * A question-paper attempt's multiple-choice answers, question id → letter.
   * Unlike the legacy MCQ runner nothing is revealed, so a choice may be changed
   * while the clock runs, as on a paper answer sheet. Empty otherwise.
   */
  choices: Record<string, Letter>;
  /**
   * Extra lined sheets a student added under a question image to continue an
   * answer, in the order added. What is written on one is stored like any other
   * answer: a box and strokes whose `slot` is `supplementSlot(id)`.
   */
  supplements: Supplement[];
  /** Question ids the student flagged to come back to. */
  flags: string[];
  /**
   * Sub-parts the student moved from where detection put their answer: a
   * `partSlot` → "text" (type it in a lined sheet) or "draw" (write on the
   * question). Only parts that differ from the manifest are listed.
   */
  partKinds: Record<string, PartKind>;
}

export type PartKind = "text" | "draw";

export interface Supplement {
  id: string;
  /** The image it follows (`imageSlot`). */
  after: string;
}

/** The slot of everything typed or drawn on a supplement. */
export function supplementSlot(id: string): string {
  return `+${id}`;
}

/** A supplement may be removed only while nothing has been written on it. */
export function isSupplementEmpty(attempt: Attempt, id: string): boolean {
  const slot = supplementSlot(id);
  return (
    !attempt.boxes.some((b) => b.slot === slot && b.text.length > 0) &&
    !attempt.strokes.some((s) => s.slot === slot)
  );
}

/** The slot of a question's `part`-th answer part (manifest order). */
export function partSlot(questionId: string, part: number): string {
  return `${questionId}#${part}`;
}

/** The slot of a question's `image`-th image (0-based, reading order). */
export function imageSlot(questionId: string, image: number): string {
  return `${questionId}@${image}`;
}

export interface QuestionPaper {
  /** 4-character syllabus code, e.g. "0607". */
  subject: string;
  /** The questions on the paper. Display order comes from the image manifest. */
  questionIds: string[];
}

// ── The append-only rules ────────────────────────────────────────────────────
//
// These four functions are the entire integrity guarantee. They are pure and
// live outside React on purpose: the guarantee should be provable by a unit test,
// not merely observable by poking at the DOM.

/** Space, newline and tab end a word. Tab is handled by the caller — it commits
 *  without inserting anything, since a literal tab in an exam answer is meaningless. */
function isWordBreak(ch: string): boolean {
  return ch === " " || ch === "\n" || ch === "\t";
}

/** Index just past the last word break — i.e. the start of the trailing word. */
function lastBreakEnd(text: string): number {
  for (let i = text.length - 1; i >= 0; i--) {
    if (isWordBreak(text[i])) return i + 1;
  }
  return 0;
}

/** The trailing word the student is still typing: everything past `commitIndex`. */
export function pendingWord(box: AnswerBox): string {
  return box.text.slice(box.commitIndex);
}

/**
 * Replaces the pending word, committing through any word break it now contains.
 *
 * This is the one write the editor makes. `AnswerBox` keeps the pending word — and
 * only the pending word — inside the hidden textarea the browser types into, then
 * hands the textarea's contents here. The browser is free to edit that textarea
 * however it likes (insert, backspace, compose, or the macOS accent menu selecting
 * a letter and overwriting it) because it physically cannot reach committed text:
 * that text is not in the textarea to edit.
 *
 * The guarantee is structural rather than a matter of catching every event. Text
 * before `commitIndex` is copied through untouched, and `commitIndex` never moves
 * backwards (hence the `max`) — so no argument to this function, however hostile,
 * can revise a committed word.
 */
export function setPending(box: AnswerBox, pending: string): AnswerBox {
  const text = box.text.slice(0, box.commitIndex) + pending;
  if (text === box.text) return box;
  return {
    ...box,
    text,
    commitIndex: Math.max(box.commitIndex, lastBreakEnd(text)),
  };
}

/**
 * Appends to the end of the box. Used where text arrives from outside the textarea
 * — the symbol palette — since everything typed flows through `setPending`.
 */
export function appendText(box: AnswerBox, insert: string): AnswerBox {
  if (!insert) return box;
  return setPending(box, pendingWord(box) + insert);
}

/** Deletes the last character, but only if it is inside the uncommitted word. */
export function backspace(box: AnswerBox): AnswerBox {
  if (box.text.length <= box.commitIndex) return box;
  return { ...box, text: box.text.slice(0, -1) };
}

/** Freezes everything typed so far. Triggered by Tab, by blur, and by any strike. */
export function commit(box: AnswerBox): AnswerBox {
  if (box.commitIndex >= box.text.length) return box;
  return { ...box, commitIndex: box.text.length };
}

/**
 * Crossing out is permanent and always commits the pending word first — otherwise
 * a student could strike a half-typed word and then backspace into the strike,
 * which has no coherent meaning.
 */
export function strikeRange(
  box: AnswerBox,
  start: number,
  end: number,
): AnswerBox {
  const lo = Math.max(0, Math.min(start, box.text.length));
  const hi = Math.max(0, Math.min(end, box.text.length));
  if (hi <= lo) return box;
  return { ...commit(box), struck: addStrike(box.struck, lo, hi) };
}

/** Strikes the whole whitespace-delimited word containing `index`. */
export function strikeWordAt(box: AnswerBox, index: number): AnswerBox {
  const word = wordAt(box.text, index);
  if (!word) return box;
  return strikeRange(box, word.start, word.end);
}

/** A box that has never been typed in may be removed; one with text may not. */
export function isDeletable(box: AnswerBox): boolean {
  return box.text.length === 0;
}

export function createBox(
  page: number,
  xPt: number,
  yPt: number,
  wPt: number,
  slot?: string,
): AnswerBox {
  return {
    ...(slot ? { slot } : {}),
    id: crypto.randomUUID(),
    page,
    xPt,
    yPt,
    wPt,
    fontSizePt: 11,
    text: "",
    struck: [],
    commitIndex: 0,
  };
}
