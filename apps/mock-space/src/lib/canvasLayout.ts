import { imageSlot, partSlot, supplementSlot, type Supplement } from "./model";
import type { PlacedQuestion } from "./questionImages";

/**
 * Geometry of the question canvas: a spreadsheet-style grid with each question's
 * images stacked down a column on the left, and its answers in a column on the
 * right, level with the sub-part each one answers.
 *
 * Everything is in CSS pixels at zoom 1 and multiplied by `scale`, so zooming
 * scales the grid, the questions and the answers together. A question image is
 * drawn at its source page's real size — `w / dpi` inches, at 72 px per inch,
 * the same 1 pt = 1 px the PDF workspace uses — so a question looks as big as it
 * would on the printed paper. Both columns start on a grid line.
 *
 * Each question starts on a grid row: a label row ("Question 3"), then each
 * image followed by any supplements the student added under it (extra lined
 * sheets to continue an answer) and a row holding the "add a supplement"
 * button, then GAP_ROWS of empty grid before the next question. A question is
 * as tall as the taller of its two columns.
 *
 * Written answers sit on ruled lines LINE_H apart — about the spacing of
 * Cambridge's own dotted lines, and one grid row — in the answer column and on
 * supplements alike. A sheet grows a line at a time as the answer outgrows it.
 */
export const CELL_W = 64;
export const ROW_H = 24;
export const GAP_ROWS = 2;
/** Spacing of the ruled lines answers are typed on. */
export const LINE_H = 24;
/** Empty grid columns left of the questions and after the answers. */
const MARGIN_COLS = 1;
export const ANSWER_COLS = 6;
const LABEL_ROWS = 1;
/** Height of the placeholder for a question with no images. */
const MISSING_ROWS = 3;
/** Multiple choice: a header row over the buttons. */
const MCQ_H = 3 * ROW_H;
/** A write-on-the-question note: one row. */
const NOTE_H = ROW_H;
const MIN_TEXT_LINES = 2;
export const SUPPLEMENT_MIN_LINES = 8;
/** Space kept between answer items that would otherwise touch. */
const ITEM_GAP = 8;

export interface CanvasImage {
  src: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export type AnswerKind = "mcq" | "text" | "draw";

export interface CanvasAnswer {
  kind: AnswerKind;
  /** Index into the question's parts; -1 for multiple choice or the whole question. */
  part: number;
  /** "(b)(ii)"; empty when the question has no sub-parts. */
  label: string;
  marks: number;
  top: number;
  height: number;
  /** Ruled lines on a text answer; 0 otherwise. */
  lines: number;
}

export interface CanvasSupplement {
  id: string;
  /** Top of its header row; the sheet starts one row below. */
  top: number;
  left: number;
  width: number;
  /** Header and sheet together. */
  height: number;
  lines: number;
}

export interface CanvasQuestion {
  id: string;
  number: number;
  /** Top of the question's label row. */
  top: number;
  /** Top of its first image (or placeholder). */
  contentTop: number;
  /** Height of its question column below the label: images, supplements, add rows. */
  contentHeight: number;
  images: CanvasImage[];
  supplements: CanvasSupplement[];
  /** Where each image's "add a supplement" row is. */
  adders: { image: number; top: number }[];
  answers: CanvasAnswer[];
}

export interface CanvasLayout {
  /** Width of the whole canvas. */
  width: number;
  /** Total height of the canvas, a whole number of rows. */
  height: number;
  cellW: number;
  rowH: number;
  lineH: number;
  /** The question column. */
  questionLeft: number;
  questionWidth: number;
  /** The answer column. */
  answerLeft: number;
  answerWidth: number;
  questions: CanvasQuestion[];
}

export interface LayoutAnswers {
  supplements?: Supplement[];
  /** Lines of typed text, by slot — a sheet grows to keep one free line below them. */
  writtenLines?: Record<string, number>;
}

/** The DOM id of a question's label row — where the question navigator scrolls to. */
export function questionAnchor(questionId: string): string {
  return `question-${questionId}`;
}

/** Rounds up to the next whole grid row. */
function toRow(y: number, rowH: number): number {
  return Math.ceil(y / rowH - 1e-9) * rowH;
}

/** Rounds up to the next whole grid column. */
function toCol(x: number, cellW: number): number {
  return Math.ceil(x / cellW - 1e-9) * cellW;
}

export function layoutCanvas(
  placed: PlacedQuestion[],
  dpi: number,
  scale: number,
  { supplements = [], writtenLines = {} }: LayoutAnswers = {},
): CanvasLayout {
  const rowH = ROW_H * scale;
  const cellW = CELL_W * scale;
  const lineH = LINE_H * scale;
  const imageScale = (72 / dpi) * scale;
  const linesFor = (slot: string, min: number) =>
    Math.max(min, (writtenLines[slot] ?? 0) + 1);

  const widest = Math.max(
    0,
    ...placed.flatMap((q) => q.images.map((img) => img.width)),
  );
  const questionLeft = MARGIN_COLS * cellW;
  const questionWidth = widest > 0 ? widest * imageScale : 8 * cellW;
  // The images carry the page's own right margin, which is gap enough.
  const answerLeft = toCol(questionLeft + questionWidth, cellW);
  const answerWidth = ANSWER_COLS * cellW;
  const width = answerLeft + answerWidth + MARGIN_COLS * cellW;

  let cursor = GAP_ROWS * rowH;
  const questions = placed.map((q) => {
    const top = cursor;
    const contentTop = top + LABEL_ROWS * rowH;
    let y = contentTop;
    const sups: CanvasSupplement[] = [];
    const adders: CanvasQuestion["adders"] = [];
    const images = q.images.map((img, i) => {
      const height = img.height * imageScale;
      const placedImg = {
        src: img.src,
        left: questionLeft,
        top: y,
        width: img.width * imageScale,
        height,
      };
      y += height;
      const after = imageSlot(q.id, i);
      for (const s of supplements.filter((x) => x.after === after)) {
        const lines = linesFor(supplementSlot(s.id), SUPPLEMENT_MIN_LINES);
        const h = rowH + lines * lineH;
        sups.push({
          id: s.id,
          top: y,
          left: questionLeft,
          width: placedImg.width,
          height: h,
          lines,
        });
        y += h;
      }
      adders.push({ image: i, top: y });
      y += rowH;
      return placedImg;
    });
    if (images.length === 0) y += MISSING_ROWS * rowH;

    // Answers want to sit level with what they answer; when two would overlap,
    // the later one moves down — never up, past what it answers.
    const wanted: (Omit<CanvasAnswer, "top"> & { want: number })[] = [];
    const whole = { part: -1, label: "", lines: 0, want: contentTop };
    if (images.length > 0) {
      if (q.mcq) {
        wanted.push({ ...whole, kind: "mcq", marks: 1, height: MCQ_H * scale });
      } else if (q.parts.length === 0) {
        wanted.push({
          ...whole,
          kind: "draw",
          marks: 0,
          height: NOTE_H * scale,
        });
      } else {
        q.parts.forEach((p, part) => {
          const imgTop = images[p.image].top;
          const base = { part, label: p.label, marks: p.marks };
          if (p.kind === "text") {
            const lines = linesFor(
              partSlot(q.id, part),
              Math.max(MIN_TEXT_LINES, p.lines),
            );
            // The sheet covers the printed lines it stands in for.
            wanted.push({
              ...base,
              kind: "text",
              lines,
              height: lines * lineH,
              want: imgTop + p.y0 * imageScale,
            });
          } else {
            // The note sits at the foot of its area, where the answer line and mark are.
            const height = NOTE_H * scale;
            wanted.push({
              ...base,
              kind: "draw",
              lines: 0,
              height,
              want: imgTop + p.y1 * imageScale - height,
            });
          }
        });
      }
    }

    let floor = contentTop;
    const answers = wanted.map(({ want, ...a }) => {
      const itemTop = Math.max(want, floor);
      floor = itemTop + a.height + ITEM_GAP * scale;
      return { ...a, top: itemTop };
    });

    const bottom = Math.max(y, ...answers.map((a) => a.top + a.height));
    cursor = toRow(bottom, rowH) + GAP_ROWS * rowH;
    return {
      id: q.id,
      number: q.number,
      top,
      contentTop,
      contentHeight: y - contentTop,
      images,
      supplements: sups,
      adders,
      answers,
    };
  });

  return {
    width,
    height: cursor,
    cellW,
    rowH,
    lineH,
    questionLeft,
    questionWidth,
    answerLeft,
    answerWidth,
    questions,
  };
}
