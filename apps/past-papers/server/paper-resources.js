/**
 * The reference material printed in a question paper — the list of formulas
 * (maths) and the Periodic Table (chemistry) — and whether a calculator is
 * allowed, read from the paper itself so nothing about a syllabus is hardcoded.
 *
 * Used by scripts/build-paper-resources.js, which renders what is found here as
 * images for Mock Space's Resources panel. Everything in this file is pure: it
 * works on `pdftotext -bbox` output, in PDF points from the page's top-left.
 */

const MONTHS = { February: 1, March: 1, June: 2, November: 3 };

/** "November2025-43.pdf" → sort key, or null for a file that is not a session paper. */
export function paperKey(file) {
  const m = /^(February|March|June|November)(\d{4})-(\d)(\d)\.pdf$/.exec(file);
  if (!m) return null;
  return [Number(m[2]), MONTHS[m[1]], Number(m[4])];
}

/** The newest session paper among `files`: the one whose layout is current. */
export function newestPaper(files) {
  let best = null;
  let bestKey = null;
  for (const f of files) {
    const k = paperKey(f);
    if (!k) continue;
    if (!bestKey || k[0] > bestKey[0] || (k[0] === bestKey[0] && (k[1] > bestKey[1] || (k[1] === bestKey[1] && k[2] > bestKey[2])))) {
      best = f;
      bestKey = k;
    }
  }
  return best;
}

/**
 * The front page's own rule. Cambridge prints one of "You may use a
 * calculator", "You should use a scientific calculator where appropriate",
 * "You should use a graphic display calculator where appropriate" (0607) or
 * "Calculators must not be used in this paper".
 *
 * → "none" | "scientific" | "graphic", or null for wording not recognised.
 */
export function calculatorRule(frontPageText) {
  const t = frontPageText.replace(/\s+/g, ' ');
  if (/calculators? must not be used/i.test(t)) return 'none';
  const allowed = /(may|should) use an? ((?:\w+ ){0,2})calculator/i.exec(t);
  if (!allowed) return null;
  return /graphic/i.test(allowed[2]) ? 'graphic' : 'scientific';
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };

/** `pdftotext -bbox` XHTML → pages of words. */
export function parseBbox(html) {
  const pages = [];
  const pageRe = /<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g;
  const wordRe = /<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([\s\S]*?)<\/word>/g;
  for (const p of html.matchAll(pageRe)) {
    const words = [];
    for (const w of p[3].matchAll(wordRe)) {
      words.push({
        x0: Number(w[1]),
        y0: Number(w[2]),
        x1: Number(w[3]),
        y1: Number(w[4]),
        text: w[5].replace(/&[a-z#0-9]+;/g, (e) => ENTITIES[e] ?? e),
      });
    }
    pages.push({ w: Number(p[1]), h: Number(p[2]), words });
  }
  return pages;
}

export const RESOURCE_KINDS = {
  formulae: { title: 'List of formulas', heading: ['list', 'of', 'formulas'] },
  periodic: { title: 'The Periodic Table', heading: ['the', 'periodic', 'table', 'of', 'elements'] },
};

const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');

/** The first word of `seq` where the page reads `heading`, word for word. */
function findHeading(words, heading) {
  for (let i = 0; i + heading.length <= words.length; i++) {
    if (heading.every((h, j) => norm(words[i + j].text) === h)) return words[i];
  }
  return null;
}

/** Which resource a page is, if any — by its printed heading. */
export function pageResource(page) {
  for (const [kind, { heading }] of Object.entries(RESOURCE_KINDS)) {
    const at = findHeading(page.words, heading);
    if (at) return { kind, heading: at };
  }
  return null;
}

/** Rotated text reads down the page: its words are taller than they are wide. */
function isRotated(words) {
  const long = words.filter((w) => w.text.length >= 4);
  if (long.length === 0) return false;
  return long.filter((w) => w.y1 - w.y0 > w.x1 - w.x0).length > long.length / 2;
}

const MARGIN_PT = 30;
/** The barcode, page number and registration marks across the top of every page. */
const HEADER_PT = 64;
/** A crop may reach this far up, for ruled borders drawn just above the first text. */
const CROP_TOP_PT = 58;
const PAD_PT = 12;
/** Above a heading: just enough for its ascenders, not the barcode printed close above it. */
const HEADING_PAD_PT = 1;

/**
 * The resource's area on its page, in points: everything printed, less the
 * page furniture — the "DO NOT WRITE IN THIS MARGIN" strips down the sides, the
 * barcode across the top and the copyright line at the foot. A formula list
 * starts at its heading (the page may share nothing else, but be safe).
 * `rotated` means the content is printed sideways, as the Periodic Table is.
 */
export function resourceCrop(page, found) {
  const footer = Math.min(
    page.h,
    ...page.words.filter((w) => w.text === '©' || /^Permission$/.test(w.text)).map((w) => w.y0),
  );
  // A formula list starts at its own heading, which on some papers sits higher
  // than the barcode strip ends on others; anything else starts below that strip.
  const top = found.kind === 'formulae' ? found.heading.y0 : HEADER_PT;
  const content = page.words.filter(
    (w) =>
      /[A-Za-z0-9]/.test(w.text) &&
      w.x0 >= MARGIN_PT &&
      w.x1 <= page.w - MARGIN_PT &&
      w.y0 >= top - 1 &&
      w.y1 <= footer - 1,
  );
  if (content.length === 0) return null;
  // Padding never reaches into the page furniture it was cropped away from.
  const x0 = Math.max(MARGIN_PT, Math.min(...content.map((w) => w.x0)) - PAD_PT);
  const x1 = Math.min(page.w - MARGIN_PT, Math.max(...content.map((w) => w.x1)) + PAD_PT);
  const y0 =
    found.kind === 'formulae'
      ? Math.max(0, found.heading.y0 - HEADING_PAD_PT)
      : Math.max(CROP_TOP_PT, Math.min(...content.map((w) => w.y0)) - PAD_PT);
  const y1 = Math.min(footer - 2, Math.max(...content.map((w) => w.y1)) + PAD_PT);
  return { x0, y0, x1, y1, rotated: isRotated(content) };
}

/**
 * Where a crop lands once its page is turned a quarter clockwise (PDF /Rotate
 * 90): the page is then `h` wide and `w` tall, and a point (x, y) moves to
 * (h - y, x).
 */
export function rotateCropClockwise(crop, page) {
  return { x0: page.h - crop.y1, y0: crop.x0, x1: page.h - crop.y0, y1: crop.x1 };
}
