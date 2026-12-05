import { describe, expect, it } from "vitest";
import { branchAliasUrl, previewMockSpaceUrl } from "./vercelPreview";

describe("previewMockSpaceUrl", () => {
  it("points a preview build at the same branch's Mock Space preview", () => {
    expect(
      previewMockSpaceUrl({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/mockspace-update" }),
    ).toBe("https://mockspace-git-feat-mockspace-update-dd10654s-projects.vercel.app");
  });

  it("leaves production, local builds and an explicit override alone", () => {
    expect(previewMockSpaceUrl({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" })).toBeNull();
    expect(previewMockSpaceUrl({})).toBeNull();
    expect(
      previewMockSpaceUrl({
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "feat/x",
        VITE_MOCK_SPACE_URL: "http://localhost:3050",
      }),
    ).toBeNull();
  });

  it("gives up when Vercel would shorten the alias", () => {
    expect(branchAliasUrl("mockspace", "Fix/Some_Thing")).toBe(
      "https://mockspace-git-fix-some-thing-dd10654s-projects.vercel.app",
    );
    expect(branchAliasUrl("mockspace", "feat/" + "a".repeat(40))).toBeNull();
  });
});
