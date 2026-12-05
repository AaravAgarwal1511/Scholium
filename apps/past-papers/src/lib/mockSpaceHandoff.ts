import { MOCK_SPACE_URL } from "@/lib/mockSpaceUrl";

export { MOCK_SPACE_URL };

/**
 * The deep link that opens a generated paper in Mock Space.
 *
 * Nothing is uploaded: Mock Space stores an attempt as its question ids and
 * shows each question as its own pre-rendered image (see
 * scripts/build-question-images.js), so the subject and ids are the whole
 * handoff. Mock Space orders the ids itself, from the image manifest, exactly
 * as the composed PDF does — so the order they are passed in does not matter.
 *
 * Must stay in step with mock-space's parseOpenPaperParams (src/lib/openPaper.ts);
 * mockSpaceHandoff.test.ts checks the parameter names against that file.
 */
export function mockSpaceOpenUrl(subject: string, questionIds: string[], title: string): string {
  const params = new URLSearchParams({
    subject,
    ids: questionIds.join(","),
    title,
  });
  return `${MOCK_SPACE_URL}/open?${params.toString()}`;
}
