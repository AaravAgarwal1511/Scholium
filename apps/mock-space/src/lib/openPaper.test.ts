import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, parseOpenPaperParams, signInRedirectTarget } from "./openPaper";

describe("parseOpenPaperParams", () => {
  const parse = (q: string) => parseOpenPaperParams(new URLSearchParams(q));

  it("reads the subject, question ids and title", () => {
    expect(parse("subject=0607&ids=P4-Q010,P4-Q002&title=Algebra")).toEqual({
      paper: { subject: "0607", questionIds: ["P4-Q010", "P4-Q002"] },
      title: "Algebra",
    });
  });

  it("drops duplicate and empty ids", () => {
    expect(parse("subject=0607&ids=P4-Q010,,P4-Q010,P4-Q002").paper?.questionIds).toEqual([
      "P4-Q010",
      "P4-Q002",
    ]);
  });

  it("has no paper when the subject or ids are missing", () => {
    expect(parse("").paper).toBeNull();
    expect(parse("subject=0607").paper).toBeNull();
    expect(parse("ids=P4-Q010").paper).toBeNull();
  });

  it("rejects anything that is not a subject code and question ids", () => {
    expect(parse("subject=../x&ids=P4-Q010").paper).toBeNull();
    expect(parse("subject=0607&ids=P4-Q010,../../etc").paper).toBeNull();
    // The old upload-based link carried a storage id instead.
    expect(parse("paper=abc-123&title=Physics").paper).toBeNull();
  });

  it("refuses more questions than Past Papers can generate", () => {
    const ids = Array.from({ length: MAX_QUESTIONS + 1 }, (_, i) => `P2-Q${i + 1}`).join(",");
    expect(parse(`subject=0625&ids=${ids}`).paper).toBeNull();
  });

  it("falls back to a generic title when none, or a blank one, is given", () => {
    expect(parse("subject=0607&ids=P4-Q010").title).toBe("Generated Paper");
    expect(parse("subject=0607&ids=P4-Q010&title=%20").title).toBe("Generated Paper");
  });
});

describe("signInRedirectTarget", () => {
  it("points back at /open with the same query, url-encoded", () => {
    expect(signInRedirectTarget(new URLSearchParams("paper=abc-123&title=Physics"))).toBe(
      "/signin?next=%2Fopen%3Fpaper%3Dabc-123%26title%3DPhysics",
    );
  });

  it("round-trips through decodeURIComponent back to a same-origin /open path", () => {
    const target = signInRedirectTarget(new URLSearchParams("paper=abc-123"));
    const next = new URL(target, "http://localhost").searchParams.get("next")!;
    expect(next.startsWith("/open?")).toBe(true);
    expect(next.startsWith("//")).toBe(false);
  });
});
