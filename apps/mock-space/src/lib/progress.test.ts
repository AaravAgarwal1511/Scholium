import { describe, expect, it } from "vitest";
import { createBox, type AnswerBox, type Stroke } from "./model";
import { questionProgress, withPartKinds, type AnswerState } from "./progress";
import type { AnswerPart, PlacedQuestion } from "./questionImages";

const DPI = 144; // 2 px per point, to keep the sums easy.

const part = (over: Partial<AnswerPart>): AnswerPart => ({
  image: 0,
  y0: 0,
  y1: 100,
  kind: "text",
  lines: 3,
  label: "(a)",
  marks: 2,
  ...over,
});

const question = (over: Partial<PlacedQuestion> = {}): PlacedQuestion => ({
  id: "P4-Q001",
  number: 1,
  images: [{ src: "a.jpg", width: 1000, height: 1000 }],
  mcq: false,
  parts: [
    part({ y0: 0, y1: 200, label: "(a)" }),
    part({ y0: 200, y1: 600, label: "(b)", kind: "draw" }),
  ],
  ...over,
});

const empty: AnswerState = { boxes: [], strokes: [], choices: {}, supplements: [] };

function typed(slot: string, text: string): AnswerBox {
  return { ...createBox(-1, 0, 0, 100, slot), text, commitIndex: text.length };
}
/** A stroke on image `i` at height `yPt` (points). */
function stroke(slot: string, yPt: number): Stroke {
  return { id: crypto.randomUUID(), page: -1, points: [10, yPt, 20, yPt], widthPt: 1.5, slot };
}

describe("questionProgress", () => {
  it("counts a multiple-choice question as one part", () => {
    const q = question({ mcq: true, parts: [] });
    expect(questionProgress(q, empty, DPI)).toEqual({ state: "unanswered", done: 0, total: 1 });
    expect(questionProgress(q, { ...empty, choices: { "P4-Q001": "B" } }, DPI)).toEqual({
      state: "answered",
      done: 1,
      total: 1,
    });
  });

  it("counts typed text in a part's own sheet", () => {
    const a = { ...empty, boxes: [typed("P4-Q001#0", "osmosis")] };
    expect(questionProgress(question(), a, DPI)).toEqual({ state: "partial", done: 1, total: 2 });
    // Whitespace alone is not an answer.
    expect(questionProgress(question(), { ...empty, boxes: [typed("P4-Q001#0", "  ")] }, DPI).done).toBe(0);
  });

  it("counts pen strokes by where on the image they fall", () => {
    // Part (b) spans pixels 200–600 → points 100–300.
    const inB = { ...empty, strokes: [stroke("P4-Q001@0", 150)] };
    expect(questionProgress(question(), inB, DPI)).toMatchObject({ done: 1, state: "partial" });
    const both = { ...inB, boxes: [typed("P4-Q001#0", "x")] };
    expect(questionProgress(question(), both, DPI)).toEqual({ state: "answered", done: 2, total: 2 });
    // Below every part: attempted nothing.
    expect(questionProgress(question(), { ...empty, strokes: [stroke("P4-Q001@0", 400)] }, DPI).done).toBe(0);
  });

  it("makes a question partial, never answered, from a supplement alone", () => {
    const a: AnswerState = {
      ...empty,
      supplements: [{ id: "s1", after: "P4-Q001@0" }],
      boxes: [typed("+s1", "continued")],
    };
    expect(questionProgress(question(), a, DPI)).toEqual({ state: "partial", done: 0, total: 2 });
    // Another question's supplement does not count.
    const other = { ...a, supplements: [{ id: "s1", after: "P4-Q002@0" }] };
    expect(questionProgress(question(), other, DPI).state).toBe("unanswered");
  });

  it("treats a question with no parts as one answer anywhere on it", () => {
    const q = question({ parts: [] });
    expect(questionProgress(q, empty, DPI).state).toBe("unanswered");
    expect(questionProgress(q, { ...empty, strokes: [stroke("P4-Q001@0", 900)] }, DPI).state).toBe("answered");
  });
});

describe("withPartKinds", () => {
  it("leaves a question alone when nothing is overridden", () => {
    const q = question();
    expect(withPartKinds(q, {})).toBe(q);
    expect(withPartKinds(q, { "P4-Q001#0": "text" })).toBe(q);
  });

  it("moves a part between typing and the pen", () => {
    const q = withPartKinds(question(), { "P4-Q001#0": "draw", "P4-Q001#1": "text" });
    expect(q.parts.map((p) => p.kind)).toEqual(["draw", "text"]);
  });

  it("gives a part moved to a sheet enough lines for its marks", () => {
    const q = question({ parts: [part({ kind: "draw", lines: 0, marks: 4 })] });
    expect(withPartKinds(q, { "P4-Q001#0": "text" }).parts[0].lines).toBe(8);
    const big = question({ parts: [part({ kind: "draw", lines: 0, marks: 20 })] });
    expect(withPartKinds(big, { "P4-Q001#0": "text" }).parts[0].lines).toBe(12);
  });
});
