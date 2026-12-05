// Where new mocks come from. Mock Space no longer accepts PDFs directly: a paper
// is generated in Past Papers and handed over through its "Open in Mock Space"
// deep link (/open — see OpenPaperPage). Overridable so a local dev server can
// point at past-papers' own dev port instead of the deployed app.
export const PAST_PAPERS_URL =
  (import.meta.env.VITE_PAST_PAPERS_URL as string | undefined)?.replace(/\/+$/, "") ||
  "https://pastpapers.thescholium.com";
