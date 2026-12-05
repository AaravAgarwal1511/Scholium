import { describe, expect, it } from "vitest";
import { paperOf, resourcesFor, type PaperResourcesFile } from "./paperResources";
import { isExtraTimePct, withExtraTime } from "./extraTime";

const file: PaperResourcesFile = {
  version: 1,
  dpi: 200,
  papers: {
    "2": {
      calc: "none",
      items: [{ k: "formulae", t: "List of formulas", f: "res-P2-formulae.jpg", w: 10, h: 20 }],
    },
    "4": {
      calc: "graphic",
      items: [{ k: "formulae", t: "List of formulas", f: "res-P4-formulae.jpg", w: 10, h: 20 }],
    },
    "6": { calc: "scientific", items: [] },
    "7": { calc: null, items: [] },
  },
};

describe("resourcesFor", () => {
  it("reads the paper number from a question id", () => {
    expect(paperOf("P4-Q010")).toBe("4");
    expect(paperOf("Q010")).toBeNull();
  });

  it("offers one paper's material and calculator rule", () => {
    const r = resourcesFor(file, "0607", ["P4-Q001", "P4-Q002"], "https://img");
    expect(r.calculator).toBe("graphic");
    expect(r.items).toEqual([
      { key: "4-formulae", title: "List of formulas", src: "https://img/0607/res-P4-formulae.jpg", width: 10, height: 20 },
    ]);
  });

  it("names each version when a mock mixes components, and keeps the most lenient calculator rule", () => {
    const r = resourcesFor(file, "0607", ["P4-Q001", "P2-Q003"], "x");
    expect(r.calculator).toBe("graphic");
    expect(r.items.map((i) => i.title)).toEqual(["List of formulas (Paper 2)", "List of formulas (Paper 4)"]);
  });

  it("allows a calculator when the wording was not recognised, and copes with unknown papers", () => {
    expect(resourcesFor(file, "0607", ["P7-Q001"]).calculator).toBe("scientific");
    expect(resourcesFor(file, "0607", ["P9-Q001"])).toEqual({ items: [], calculator: "scientific" });
    expect(resourcesFor(file, "0607", ["P6-Q001", "P7-Q001"]).calculator).toBe("scientific");
    expect(resourcesFor(file, "0607", ["P2-Q001", "P6-Q001"]).calculator).toBe("scientific");
    expect(resourcesFor(file, "0607", ["P2-Q001", "P2-Q002"]).calculator).toBe("none");
    expect(resourcesFor(file, "0607", ["P2-Q001", "P7-Q001"]).calculator).toBe("scientific");
  });
});

describe("extra time", () => {
  it("adds the percentage, rounding up to a whole minute", () => {
    expect(withExtraTime(90, 0)).toBe(90);
    expect(withExtraTime(90, 25)).toBe(113);
    expect(withExtraTime(45, 50)).toBe(68);
    expect(withExtraTime(120, 25)).toBe(150);
  });

  it("accepts only the offered percentages", () => {
    expect(isExtraTimePct(25)).toBe(true);
    expect(isExtraTimePct(30)).toBe(false);
    expect(isExtraTimePct("25")).toBe(false);
  });
});
