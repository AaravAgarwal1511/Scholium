import { describe, expect, it } from "vitest";
import {
  CELL_W,
  GAP_ROWS,
  LINE_H,
  ROW_H,
  SUPPLEMENT_MIN_LINES,
  layoutCanvas,
} from "./canvasLayout";
import type { AnswerPart, PlacedQuestion } from "./questionImages";

// 200 dpi source images: a full-width A4 crop is 1654 px ≈ 595.4 pt wide.
const DPI = 200;
const q = (
  id: string,
  number: number,
  heights: number[],
  extra: { mcq?: boolean; parts?: AnswerPart[] } = {},
): PlacedQuestion => ({
  id,
  number,
  images: heights.map((h, i) => ({
    src: `/${id}-${i + 1}.jpg`,
    width: 1654,
    height: h,
  })),
  mcq: extra.mcq ?? false,
  parts: extra.parts ?? [],
});
const part = (
  image: number,
  y0: number,
  y1: number,
  kind: "text" | "draw",
  lines = 3,
): AnswerPart => ({
  image,
  y0,
  y1,
  kind,
  lines,
  label: "(a)",
  marks: 2,
});

describe("layoutCanvas", () => {
  it("draws images at their printed size (72 px per inch)", () => {
    const layout = layoutCanvas([q("P4-Q001", 1, [1000])], DPI, 1);
    expect(layout.questionWidth).toBeCloseTo((1654 * 72) / DPI);
    expect(layout.questions[0].images[0].height).toBeCloseTo((1000 * 72) / DPI);
  });

  it("starts every question on a grid row, with a label row above its images", () => {
    const layout = layoutCanvas(
      [q("A", 1, [513]), q("B", 2, [97]), q("C", 3, [1001])],
      DPI,
      1,
    );
    for (const question of layout.questions) {
      expect(question.top % ROW_H).toBeCloseTo(0);
      expect(question.contentTop - question.top).toBe(ROW_H);
    }
    expect(layout.height % ROW_H).toBeCloseTo(0);
  });

  it("leaves at least GAP_ROWS of empty grid between questions", () => {
    const layout = layoutCanvas([q("A", 1, [513]), q("B", 2, [97])], DPI, 1);
    const [a, b] = layout.questions;
    expect(b.top - (a.contentTop + a.contentHeight)).toBeGreaterThanOrEqual(
      GAP_ROWS * ROW_H,
    );
  });

  it("follows each image with a row for adding a supplement", () => {
    const [question] = layoutCanvas([q("A", 1, [1000, 400])], DPI, 1).questions;
    const [first, second] = question.images;
    expect(question.adders).toEqual([
      { image: 0, top: first.top + first.height },
      { image: 1, top: second.top + second.height },
    ]);
    expect(second.top).toBeCloseTo(first.top + first.height + ROW_H);
    expect(question.contentHeight).toBeCloseTo(
      first.height + second.height + 2 * ROW_H,
    );
  });

  it("puts supplements under the image they follow, in the order added, and grows them with their text", () => {
    const supplements = [
      { id: "s1", after: "A@0" },
      { id: "s2", after: "A@0" },
      { id: "s3", after: "A@1" },
    ];
    const [question] = layoutCanvas([q("A", 1, [1000, 400])], DPI, 1, {
      supplements,
      writtenLines: { "+s2": SUPPLEMENT_MIN_LINES + 3 },
    }).questions;
    const [first, second] = question.images;
    const [s1, s2, s3] = question.supplements;
    expect(question.supplements.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(s1.top).toBeCloseTo(first.top + first.height);
    expect(s1.lines).toBe(SUPPLEMENT_MIN_LINES);
    expect(s1.height).toBe(ROW_H + SUPPLEMENT_MIN_LINES * LINE_H);
    expect(s2.top).toBeCloseTo(s1.top + s1.height);
    expect(s2.lines).toBe(SUPPLEMENT_MIN_LINES + 4); // one free line below the text
    expect(question.adders[0].top).toBeCloseTo(s2.top + s2.height);
    expect(second.top).toBeCloseTo(question.adders[0].top + ROW_H);
    expect(s3.top).toBeCloseTo(second.top + second.height);
  });

  it("scales the grid and the questions together", () => {
    const one = layoutCanvas([q("A", 1, [1000])], DPI, 1);
    const two = layoutCanvas([q("A", 1, [1000])], DPI, 2);
    expect(two.rowH).toBe(ROW_H * 2);
    expect(two.cellW).toBe(CELL_W * 2);
    expect(two.width).toBeCloseTo(one.width * 2);
    expect(two.answerLeft).toBeCloseTo(one.answerLeft * 2);
    expect(two.height).toBeCloseTo(one.height * 2);
  });

  it("reserves room for a question with no images", () => {
    const layout = layoutCanvas([q("A", 1, [])], DPI, 1);
    expect(layout.questions[0].images).toEqual([]);
    expect(layout.questions[0].contentHeight).toBeGreaterThan(0);
    expect(layout.width).toBeGreaterThan(0);
  });

  it("puts the questions on the left and the answers in a column to their right, on grid lines", () => {
    const layout = layoutCanvas([q("A", 1, [1000])], DPI, 1);
    expect(layout.questionLeft).toBe(CELL_W);
    expect(layout.questions[0].images[0].left).toBe(CELL_W);
    expect(layout.answerLeft).toBeGreaterThanOrEqual(
      layout.questionLeft + layout.questionWidth,
    );
    expect(layout.answerLeft % CELL_W).toBe(0);
    expect(layout.width).toBeGreaterThan(
      layout.answerLeft + layout.answerWidth,
    );
  });

  it("sets a text answer level with the dotted lines it replaces", () => {
    const layout = layoutCanvas(
      [q("A", 1, [1000], { parts: [part(0, 400, 700, "text")] })],
      DPI,
      1,
    );
    const [question] = layout.questions;
    const [answer] = question.answers;
    expect(answer.kind).toBe("text");
    expect(answer.top).toBeCloseTo(question.images[0].top + (400 * 72) / DPI);
    expect(answer.lines).toBe(3);
    expect(answer.height).toBe(3 * LINE_H);
  });

  it("grows a text answer a line at a time once its text fills the printed lines", () => {
    const parts = [part(0, 400, 700, "text", 3)];
    const lines = (written: number) =>
      layoutCanvas([q("A", 1, [1000], { parts })], DPI, 1, {
        writtenLines: { "A#0": written },
      }).questions[0].answers[0].lines;
    expect([lines(1), lines(2), lines(3), lines(5)]).toEqual([3, 3, 4, 6]);
  });

  it("finds a part on a later image of a multi-page question", () => {
    const layout = layoutCanvas(
      [q("A", 1, [1000, 800], { parts: [part(1, 100, 400, "text")] })],
      DPI,
      1,
    );
    const [question] = layout.questions;
    expect(question.answers[0].top).toBeCloseTo(
      question.images[1].top + (100 * 72) / DPI,
    );
  });

  it("pushes an answer down rather than let two overlap", () => {
    const parts = [part(0, 100, 120, "text", 8), part(0, 130, 160, "text", 2)];
    const [question] = layoutCanvas(
      [q("A", 1, [1000], { parts })],
      DPI,
      1,
    ).questions;
    const [a, b] = question.answers;
    expect(b.top).toBeGreaterThan(a.top + a.height);
  });

  it("makes a question tall enough for its answers, not just its images", () => {
    const parts = [part(0, 0, 20, "text", 12), part(0, 30, 40, "text", 12)];
    const layout = layoutCanvas(
      [q("A", 1, [100], { parts }), q("B", 2, [100])],
      DPI,
      1,
    );
    const [a, b] = layout.questions;
    const lastAnswer = a.answers[a.answers.length - 1];
    expect(b.top).toBeGreaterThanOrEqual(
      lastAnswer.top + lastAnswer.height + GAP_ROWS * ROW_H,
    );
  });

  it("gives multiple choice one answer item, and an unparsed question a write-on-it note", () => {
    const layout = layoutCanvas(
      [q("A", 1, [300], { mcq: true }), q("B", 2, [300])],
      DPI,
      1,
    );
    expect(
      layout.questions.map((x) => x.answers.map((a) => [a.kind, a.part])),
    ).toEqual([[["mcq", -1]], [["draw", -1]]]);
  });
});
