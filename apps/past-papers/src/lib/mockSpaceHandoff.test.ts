// @vitest-environment node
//
// This file needs node's real `import.meta.url` (a `file:` URL) to resolve the
// cross-app path below. jsdom — the "unit" project's default environment,
// needed by every other test in this directory for DOM globals — gives
// import.meta.url a synthetic, non-file URL instead, so readFileSync rejects it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOCK_SPACE_URL } from "./mockSpaceUrl";
import { mockSpaceOpenUrl } from "./mockSpaceHandoff";

describe("mockSpaceOpenUrl", () => {
  it("carries the subject, ids and title to mock-space's /open route", () => {
    const url = new URL(mockSpaceOpenUrl("0607", ["P4-Q010", "P4-Q002"], "Number & Algebra"));
    expect(`${url.origin}${url.pathname}`).toBe(`${MOCK_SPACE_URL}/open`);
    expect(url.searchParams.get("subject")).toBe("0607");
    expect(url.searchParams.get("ids")).toBe("P4-Q010,P4-Q002");
    expect(url.searchParams.get("title")).toBe("Number & Algebra");
  });

  /**
   * mock-space parses this link in src/lib/openPaper.ts. This app cannot import
   * that module — `pnpm boundaries` forbids cross-app imports — so read its
   * source and check it asks for the same parameter names, the same way
   * mock-space's paperRetention.test.ts checks api/prune-papers.js.
   */
  it("uses the parameter names mock-space's openPaper.ts reads", () => {
    const parser = readFileSync(
      new URL("../../../mock-space/src/lib/openPaper.ts", import.meta.url),
      "utf8",
    );
    for (const name of ["subject", "ids", "title"]) {
      expect(parser, `openPaper.ts does not read "${name}"`).toContain(`get("${name}")`);
    }
  });
});

describe("MOCK_SPACE_URL", () => {
  it("has no trailing slash, so a path can always be appended directly", () => {
    expect(MOCK_SPACE_URL.endsWith("/")).toBe(false);
  });

  // past-papers moved to a custom domain once before while its own OWN_APP_URL
  // constant still said the old *.vercel.app address (see App.tsx's comment on
  // that incident) — the lookup silently missed and nobody noticed until the
  // subtitle looked wrong. mockSpaceUrl.ts's fallback is the same kind of
  // hardcoded copy of a value mock-space owns, just in a different app, so it
  // can go stale the same way. Catch it here instead.
  it("matches mock-space's own OWN_APP_URL", () => {
    const appSource = readFileSync(
      new URL("../../../mock-space/src/App.tsx", import.meta.url),
      "utf8",
    );
    const match = appSource.match(/const OWN_APP_URL = "([^"]+)";/);
    expect(match, "OWN_APP_URL not found in mock-space's App.tsx").toBeTruthy();
    expect(MOCK_SPACE_URL).toBe(match![1]);
  });
});
