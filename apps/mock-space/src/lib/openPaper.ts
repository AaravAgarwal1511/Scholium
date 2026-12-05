// Query-param handling for /open?subject=<code>&ids=<id,id,…>&title=<name>,
// the entry point for a paper handed off from Past Papers (its
// mockSpaceHandoff.ts builds this link). Pulled out of OpenPaperPage so the
// parsing and the same-origin redirect target can be unit tested without
// rendering React.
import { isQuestionId, isSubjectCode } from "./questionImages";
import type { QuestionPaper } from "./model";

/** Past Papers' own cap on one generated paper (server/compose-handler.js). */
export const MAX_QUESTIONS = 400;

export interface OpenPaperParams {
  /** null when the link is missing, or carries anything that is not a valid
   *  subject code and list of question ids — the page then says so. */
  paper: QuestionPaper | null;
  title: string;
}

export function parseOpenPaperParams(searchParams: URLSearchParams): OpenPaperParams {
  const title = searchParams.get("title")?.trim() || "Generated Paper";
  const subject = searchParams.get("subject") ?? "";
  const ids = (searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const questionIds = [...new Set(ids)];

  const valid =
    isSubjectCode(subject) &&
    questionIds.length > 0 &&
    questionIds.length <= MAX_QUESTIONS &&
    questionIds.every(isQuestionId);

  return { paper: valid ? { subject, questionIds } : null, title };
}

/**
 * Where to send a signed-out visitor to sign in, so they land back on this
 * exact /open link afterwards. Always same-origin — built from this route's
 * own query string, never from anything an attacker could redirect through —
 * which is what lets Auth.tsx trust its `next` param without a separate check
 * here.
 */
export function signInRedirectTarget(searchParams: URLSearchParams): string {
  return `/signin?next=${encodeURIComponent(`/open?${searchParams.toString()}`)}`;
}
