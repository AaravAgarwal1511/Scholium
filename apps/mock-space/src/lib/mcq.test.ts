import { describe, expect, it } from "vitest";
import { choose, createMcqState, score, type McqQuestion, type McqState } from "./mcq";

const q = (over: Partial<McqQuestion> = {}): McqQuestion => ({
  seq: 1,
  label: "June 2018 Q1",
  answer: "A",
  bands: [{ page: 0, yTopPt: 72, yBotPt: 183 }],
  ...over,
});

describe("createMcqState", () => {
  it("starts every question unanswered", () => {
    const state = createMcqState([q({ seq: 1 }), q({ seq: 2 })]);
    expect(state.choices).toEqual([null, null]);
    expect(state.questions).toHaveLength(2);
  });
});

describe("choose", () => {
  it("records a choice at the given index", () => {
    const state = createMcqState([q()]);
    const next = choose(state, 0, "B");
    expect(next.choices).toEqual(["B"]);
  });

  it("is a no-op once a question has already been answered — the integrity guarantee", () => {
    const answered = choose(createMcqState([q()]), 0, "B");
    const reAnswered = choose(answered, 0, "C");
    expect(reAnswered.choices).toEqual(["B"]);
    expect(reAnswered).toBe(answered); // no new object when nothing changed
  });

  it("ignores an out-of-range index", () => {
    const state = createMcqState([q()]);
    expect(choose(state, 5, "A")).toBe(state);
    expect(choose(state, -1, "A")).toBe(state);
  });

  it("does not mutate the original state", () => {
    const state = createMcqState([q()]);
    choose(state, 0, "B");
    expect(state.choices).toEqual([null]);
  });
});

describe("score", () => {
  it("counts correct, answered and total", () => {
    const state: McqState = {
      questions: [q({ seq: 1, answer: "A" }), q({ seq: 2, answer: "B" }), q({ seq: 3, answer: "C" })],
      choices: ["A", "D", null],
    };
    expect(score(state)).toEqual({ correct: 1, answered: 2, total: 3 });
  });

  it("is all zeros for a freshly created state", () => {
    expect(score(createMcqState([q(), q({ seq: 2 })]))).toEqual({
      correct: 0,
      answered: 0,
      total: 2,
    });
  });
});
