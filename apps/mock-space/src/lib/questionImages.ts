/**
 * Question images — what a Mock Space paper is made of.
 *
 * Past Papers pre-renders every question as one or more images
 * (apps/past-papers/scripts/build-question-images.js): a question that runs over
 * several source pages becomes several images, in reading order. Per subject:
 *
 *   <subject>/<id>-<n>.jpg
 *   <subject>/manifest.json   { version, dpi, questions: { <id>: { o, img: [{ f, w, h }], p | mcq } } }
 *
 * `o` is the question's position in the composer's order (exam date, then
 * question number), so a paper shows its questions exactly as the PDF Past
 * Papers generated does. `w`/`h` are pixel sizes, so the canvas is laid out
 * before any image arrives. `p` says where each sub-part is answered (a text box
 * beside it, or written on the image — see past-papers' server/answer-layout.js);
 * a multiple-choice question has `mcq: 1` instead.
 *
 * Images load straight from QUESTION_IMAGES_URL — an <img> needs no CORS. The
 * manifest is read with fetch(), which does, and the R2 bucket sends no CORS
 * headers; so it is read same-origin through MANIFEST_BASE, which vercel.json
 * (prod) and vite.config.ts (dev) proxy to the same place.
 */

export const QUESTION_IMAGES_URL =
  (import.meta.env.VITE_QUESTION_IMAGES_URL as string | undefined)?.replace(
    /\/+$/,
    "",
  ) || "https://pub-1bf92105a2d0482ba5cbe61f4bc39021.r2.dev/question-images";

export const MANIFEST_BASE = "/question-images";

export interface ManifestImage {
  /** File name within the subject folder. */
  f: string;
  /** Pixel width and height. */
  w: number;
  h: number;
}

/** One sub-part's answer area, in the pixels of image `i`. */
export interface ManifestPart {
  i: number;
  y0: number;
  y1: number;
  /** "t": a text box beside it. "d": written on the image. */
  k: "t" | "d";
  /** Answer lines printed (or, with none printed, allowed for). */
  n: number;
  /** "(b)(ii)"; empty for a question with no sub-parts. */
  l: string;
  /** Marks. */
  m: number;
}

export interface ManifestQuestion {
  o: number;
  img: ManifestImage[];
  p?: ManifestPart[];
  mcq?: 1;
}

export interface QuestionManifest {
  version: number;
  dpi: number;
  questions: Record<string, ManifestQuestion>;
}

export interface AnswerPart {
  /** Which image it is on. */
  image: number;
  /** Its answer area in that image's pixels. */
  y0: number;
  y1: number;
  kind: "text" | "draw";
  lines: number;
  label: string;
  marks: number;
}

export interface QuestionImage {
  src: string;
  width: number;
  height: number;
}

export interface PlacedQuestion {
  id: string;
  /** 1-based, in display order. */
  number: number;
  /** Empty when the manifest has no such question — shown as unavailable. */
  images: QuestionImage[];
  /** Multiple choice: answered with four buttons. */
  mcq: boolean;
  /** Where each sub-part is answered. Empty for multiple choice, and when unknown. */
  parts: AnswerPart[];
}

const ID_RE = /^P\d+-Q\d+$/;
const SUBJECT_RE = /^\d{4}$/;

export function isQuestionId(id: string): boolean {
  return ID_RE.test(id);
}

export function isSubjectCode(code: string): boolean {
  return SUBJECT_RE.test(code);
}

/**
 * The paper's questions in display order, each with its images. Ids the
 * manifest does not know go last, in the order given, with no images — the
 * canvas shows a placeholder rather than silently dropping a question.
 */
export function placeQuestions(
  manifest: QuestionManifest,
  subject: string,
  questionIds: string[],
  base: string = QUESTION_IMAGES_URL,
): PlacedQuestion[] {
  const known = questionIds.filter((id) => manifest.questions[id]);
  const unknown = questionIds.filter((id) => !manifest.questions[id]);
  known.sort((a, b) => manifest.questions[a].o - manifest.questions[b].o);

  return [...known, ...unknown].map((id, i) => {
    const q = manifest.questions[id];
    const images = (q?.img ?? []).map((img) => ({
      src: `${base}/${subject}/${img.f}`,
      width: img.w,
      height: img.h,
    }));
    return {
      id,
      number: i + 1,
      images,
      mcq: q?.mcq === 1,
      parts: (q?.p ?? [])
        .filter((p) => p.i >= 0 && p.i < images.length)
        .map((p) => ({
          image: p.i,
          y0: p.y0,
          y1: p.y1,
          kind: p.k === "t" ? "text" : "draw",
          lines: p.n,
          label: p.l,
          marks: p.m,
        })),
    };
  });
}

function isManifest(value: unknown): value is QuestionManifest {
  if (!value || typeof value !== "object") return false;
  const m = value as Partial<QuestionManifest>;
  return (
    typeof m.version === "number" &&
    !!m.questions &&
    typeof m.questions === "object"
  );
}

const cache = new Map<string, Promise<QuestionManifest>>();

/** Fetched once per subject per page load; a failure is not cached. */
export function loadManifest(subject: string): Promise<QuestionManifest> {
  if (!isSubjectCode(subject))
    return Promise.reject(new Error(`Unknown subject "${subject}"`));
  let pending = cache.get(subject);
  if (!pending) {
    pending = fetch(`${MANIFEST_BASE}/${subject}/manifest.json`)
      .then(async (res) => {
        if (!res.ok)
          throw new Error(`Could not load the question list (${res.status})`);
        const body: unknown = await res.json();
        if (!isManifest(body))
          throw new Error("The question list is malformed");
        return body;
      })
      .catch((err) => {
        cache.delete(subject);
        throw err;
      });
    cache.set(subject, pending);
  }
  return pending;
}
