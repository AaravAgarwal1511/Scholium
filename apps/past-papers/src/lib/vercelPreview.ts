// A Vercel preview of Past Papers should hand papers to the Mock Space preview
// built from the same branch, not to production — otherwise a change to the
// handoff can't be tried before it ships. Vercel gives every project a stable
// alias per branch, `<project>-git-<branch>-<scope>.vercel.app`, so the build can
// name Mock Space's from the branch it is building. Pure, so vite.config.ts and
// its test can both use it.

/** Mock Space's Vercel project, and the team both projects live in. */
export const MOCK_SPACE_PROJECT = "mockspace";
export const VERCEL_SCOPE = "dd10654s-projects";

/** DNS caps a label at 63 characters; past that Vercel shortens the alias with a hash we can't predict. */
const MAX_LABEL = 63;

/**
 * The branch alias of `project` for `branch`, or null when Vercel would have
 * had to shorten it.
 */
export function branchAliasUrl(project: string, branch: string, scope: string = VERCEL_SCOPE): string | null {
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return null;
  const label = `${project}-git-${slug}-${scope}`;
  return label.length <= MAX_LABEL ? `https://${label}.vercel.app` : null;
}

/**
 * Where a build should send "Open in Mock Space": the same branch's Mock Space
 * preview on a Vercel preview build, unless VITE_MOCK_SPACE_URL already says;
 * null leaves mockSpaceUrl.ts's own default (production) in charge.
 */
export function previewMockSpaceUrl(env: Record<string, string | undefined>): string | null {
  if (env.VITE_MOCK_SPACE_URL) return null;
  if (env.VERCEL_ENV !== "preview" || !env.VERCEL_GIT_COMMIT_REF) return null;
  return branchAliasUrl(MOCK_SPACE_PROJECT, env.VERCEL_GIT_COMMIT_REF);
}
