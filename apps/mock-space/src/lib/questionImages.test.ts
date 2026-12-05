import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isQuestionId,
  isSubjectCode,
  loadManifest,
  placeQuestions,
  type QuestionManifest,
} from "./questionImages";

const manifest: QuestionManifest = {
  version: 1,
  dpi: 200,
  questions: {
    "P4-Q001": { o: 0, img: [{ f: "P4-Q001-1.jpg", w: 1654, h: 900 }] },
    "P4-Q010": {
      o: 5,
      img: [
        { f: "P4-Q010-1.jpg", w: 1654, h: 1960 },
        { f: "P4-Q010-2.jpg", w: 1654, h: 400 },
      ],
    },
    "P4-Q200": {
      o: 2,
      img: [{ f: "P4-Q200-1.jpg", w: 1654, h: 700 }],
      p: [
        { i: 0, y0: 100, y1: 300, k: "t", n: 4, l: "(a)", m: 2 },
        { i: 0, y0: 300, y1: 650, k: "d", n: 0, l: "(b)", m: 3 },
        { i: 4, y0: 0, y1: 10, k: "t", n: 1, l: "(c)", m: 1 },
      ],
    },
    "P2-Q007": { o: 1, img: [{ f: "P2-Q007-1.jpg", w: 1654, h: 300 }], mcq: 1 },
  },
};

describe("placeQuestions", () => {
  it("orders by the manifest's composer order, not the order given", () => {
    const placed = placeQuestions(
      manifest,
      "0607",
      ["P4-Q010", "P4-Q001", "P4-Q200"],
      "/img",
    );
    expect(placed.map((q) => q.id)).toEqual(["P4-Q001", "P4-Q200", "P4-Q010"]);
    expect(placed.map((q) => q.number)).toEqual([1, 2, 3]);
  });

  it("keeps a multi-page question's images in reading order, with sizes", () => {
    const [q] = placeQuestions(manifest, "0607", ["P4-Q010"], "/img");
    expect(q.images).toEqual([
      { src: "/img/0607/P4-Q010-1.jpg", width: 1654, height: 1960 },
      { src: "/img/0607/P4-Q010-2.jpg", width: 1654, height: 400 },
    ]);
  });

  it("keeps unknown ids, last and imageless, instead of dropping them", () => {
    const placed = placeQuestions(
      manifest,
      "0607",
      ["P4-Q999", "P4-Q001"],
      "/img",
    );
    expect(placed.map((q) => q.id)).toEqual(["P4-Q001", "P4-Q999"]);
    expect(placed[1].images).toEqual([]);
  });
});

describe("answer parts", () => {
  it("carries each sub-part's answer area and kind, dropping parts off its images", () => {
    const [q] = placeQuestions(manifest, "0607", ["P4-Q200"], "/img");
    expect(q.mcq).toBe(false);
    expect(q.parts).toEqual([
      {
        image: 0,
        y0: 100,
        y1: 300,
        kind: "text",
        lines: 4,
        label: "(a)",
        marks: 2,
      },
      {
        image: 0,
        y0: 300,
        y1: 650,
        kind: "draw",
        lines: 0,
        label: "(b)",
        marks: 3,
      },
    ]);
  });

  it("flags multiple choice, and gives a version-1 entry no parts", () => {
    const placed = placeQuestions(
      manifest,
      "0607",
      ["P2-Q007", "P4-Q001"],
      "/img",
    );
    expect(placed.map((q) => [q.id, q.mcq, q.parts])).toEqual([
      ["P4-Q001", false, []],
      ["P2-Q007", true, []],
    ]);
  });
});

describe("id validation", () => {
  it("accepts real question ids and subject codes only", () => {
    expect(isQuestionId("P4-Q010")).toBe(true);
    expect(isQuestionId("P4-Q010-1.jpg")).toBe(false);
    expect(isQuestionId("../x")).toBe(false);
    expect(isSubjectCode("0607")).toBe(true);
    expect(isSubjectCode("06070")).toBe(false);
    expect(isSubjectCode("../")).toBe(false);
  });
});

describe("loadManifest", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetches a subject's manifest same-origin", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(manifest)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadManifest("0580")).resolves.toEqual(manifest);
    expect(fetchMock).toHaveBeenCalledWith(
      "/question-images/0580/manifest.json",
    );
  });

  it("rejects a bad subject without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadManifest("../etc")).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not cache a failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(manifest)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadManifest("0610")).rejects.toThrow(/404/);
    await expect(loadManifest("0610")).resolves.toEqual(manifest);
  });
});
