// Where a question wants its answers — read once, at image-build time, so Mock
// Space can put an answer control beside each sub-part (scripts/build-question-images.js).
//
// Two sources, each used for what it is reliable at:
//
//   - pixels (a grayscale render of the crop) find the dotted answer lines and
//     their exact extent. Cambridge draws them as text in some papers and as
//     vector dashes in others; in a render they all look the same.
//   - the crop's text lines (compose-pdf's content-stream reader) find the mark
//     allocations "[n]" that end every sub-part, and the "(a)" / "(ii)" labels.
//
// A sub-part is the stretch between one mark allocation and the next. If its
// dotted lines run across most of the page it is a written answer ("text": a
// text box beside it). Anything else — a table to fill in, a blank working
// space, a short "x = ......" answer line — is answered on the image itself
// ("draw").

/** Binary PGM (P5, maxval ≤ 255), as `pdftoppm -gray` writes it. */
export function parsePgm(buf) {
  let pos = 0;
  const fields = [];
  while (fields.length < 4) {
    while (pos < buf.length && /\s/.test(String.fromCharCode(buf[pos]))) pos++;
    if (buf[pos] === 0x23) {
      while (pos < buf.length && buf[pos] !== 0x0a) pos++;
      continue;
    }
    let tok = '';
    while (pos < buf.length && !/\s/.test(String.fromCharCode(buf[pos]))) tok += String.fromCharCode(buf[pos++]);
    fields.push(tok);
  }
  if (fields[0] !== 'P5') throw new Error(`Not a binary PGM (${fields[0]})`);
  const w = Number(fields[1]);
  const h = Number(fields[2]);
  if (Number(fields[3]) > 255) throw new Error('16-bit PGM is not supported');
  pos++; // the single whitespace byte after maxval
  return { w, h, data: buf.subarray(pos, pos + w * h) };
}

const DARK = 160;
/** Widest dark run, px, still counted as a dot (a 200 dpi full stop is ~3–4 px). */
const MAX_DOT = 7;
/** Gap range between neighbouring dots, px. */
const MIN_GAP = 1;
const MAX_GAP = 14;
const MIN_DOTS = 12;
/** Rows this far above and below a dotted row must be clear across its span. */
const CLEAR_DY = 5;

function darkRuns(img, y) {
  const runs = [];
  const row = y * img.w;
  let start = -1;
  for (let x = 0; x <= img.w; x++) {
    const dark = x < img.w && img.data[row + x] < DARK;
    if (dark && start < 0) start = x;
    else if (!dark && start >= 0) {
      runs.push([start, x]);
      start = -1;
    }
  }
  return runs;
}

function darkCount(img, y, x0, x1) {
  if (y < 0 || y >= img.h) return 0;
  let n = 0;
  const row = y * img.w;
  for (let x = x0; x < x1; x++) if (img.data[row + x] < DARK) n++;
  return n;
}

/**
 * Dotted answer lines in a grayscale image: `[{ y, x0, x1 }]`, pixels, top to
 * bottom. A dotted row is a long chain of small, evenly gapped dark runs with
 * clear space directly above and below — which is what rules out a row through
 * the middle of ordinary text, whose strokes continue vertically.
 */
export function findDottedLines(img) {
  const rows = [];
  for (let y = 0; y < img.h; y++) {
    let chain = [];
    const flush = () => {
      if (chain.length >= MIN_DOTS) rows.push({ y, x0: chain[0][0], x1: chain[chain.length - 1][1] });
      chain = [];
    };
    for (const run of darkRuns(img, y)) {
      if (run[1] - run[0] > MAX_DOT) {
        flush();
        continue;
      }
      const prev = chain[chain.length - 1];
      const gap = prev ? run[0] - prev[1] : 0;
      if (prev && (gap < MIN_GAP || gap > MAX_GAP)) flush();
      chain.push(run);
    }
    flush();
  }

  // Merge the 2–4 rows one line of dots occupies, then require clear rows
  // around the merged band.
  const lines = [];
  for (const r of rows) {
    const line = lines.find((l) => r.y - l.yMax <= 2 && r.x0 < l.x1 && r.x1 > l.x0);
    if (line) {
      line.yMax = r.y;
      line.x0 = Math.min(line.x0, r.x0);
      line.x1 = Math.max(line.x1, r.x1);
    } else lines.push({ yMin: r.y, yMax: r.y, x0: r.x0, x1: r.x1 });
  }
  return lines
    .filter((l) => l.yMax - l.yMin <= 6)
    .filter((l) => {
      const span = l.x1 - l.x0;
      const allowed = span * 0.02;
      return (
        darkCount(img, l.yMin - CLEAR_DY, l.x0, l.x1) <= allowed &&
        darkCount(img, l.yMax + CLEAR_DY, l.x0, l.x1) <= allowed
      );
    })
    .map((l) => ({ y: Math.round((l.yMin + l.yMax) / 2), x0: l.x0, x1: l.x1 }));
}

/** A solid dark run at least this share of the width is a ruled line. */
const RULE = 0.15;

/**
 * Solid horizontal rules — table borders, graph axes and grids, answer boxes:
 * `[y]` in px, one per rule (a 1–3 px thick line is one entry). Their presence
 * is what marks a sub-part with no dotted lines as "fill this in on the image".
 */
export function findRules(img) {
  const ys = [];
  const min = img.w * RULE;
  for (let y = 0; y < img.h; y++) {
    if (darkRuns(img, y).some(([a, b]) => b - a >= min)) {
      if (ys.length && y - ys[ys.length - 1].end <= 1) ys[ys.length - 1].end = y;
      else ys.push({ start: y, end: y });
    }
  }
  return ys.map((r) => Math.round((r.start + r.end) / 2));
}

const MARK_RE = /\[(\d{1,2})\]/g;
const LABEL_RE = /^\s*(?:\d{1,2}\s*)?(?:\(([a-z])\))?\s*(?:\(([ivx]{1,4})\))?/;

/** Tracks "(b)(ii)" as it is read down a question. `(i)` after `(h)` is the letter. */
function nextLabel(state, text) {
  const m = LABEL_RE.exec(text);
  if (!m) return state;
  let [, letter, roman] = m;
  // "(i)", "(v)" and "(x)" read as a single letter by the pattern; they are
  // the letter only straight after (h), (u) and (w).
  const PREV = { i: 'h', v: 'u', x: 'w' };
  if (letter && !roman && PREV[letter] && state.letter !== PREV[letter]) [letter, roman] = [undefined, letter];
  if (!letter && roman === 'i' && state.letter === 'h') [letter, roman] = ['i', undefined];
  if (letter) return { letter, roman: roman ?? null };
  if (roman) return { ...state, roman };
  return state;
}

function labelOf(state) {
  return `${state.letter ? `(${state.letter})` : ''}${state.roman ? `(${state.roman})` : ''}`;
}

/** A dotted line this wide (share of the image) counts as "runs across the page". */
export const LONG_LINE = 0.45;
/** Dotted lines sit on the baseline the mark "[n]" is printed on; allow for that. */
const MARK_SLACK_PT = 6;
/** Empty vertical space, pt, big enough to be working space. */
const WORKING_SPACE_PT = 45;
/** A text box with no printed lines to size it from: lines per mark, capped. */
const LINES_PER_MARK = 2;
/** Wording that sends the answer onto a figure, table or graph. */
const DRAW_WORDS = /\b(sketch|draw|plot|shade|label|complete the (table|diagram|graph)|on (fig|the (graph|grid|diagram|table|axes|map))|in (fig|the table))/i;
const MAX_LINES = 12;

/**
 * The answer parts of one question, from its images in reading order.
 * Each image: `{ w, h }` in px, `lines` (text, y in points from the crop top),
 * `dots` (findDottedLines) and `rules` (findRules), px. Returns
 * `[{ i, y0, y1, k: "t" | "d", n, l, m }]`: image index, the part's answer area
 * in that image's px, kind (text box beside it, or write on the image), how
 * many lines of answer, label, marks. Empty when no mark allocation was found
 * (multiple choice, or text that could not be read).
 *
 *   - Dotted lines, mostly running across the page → "t", one per line.
 *   - Otherwise, if there is something to fill in on the image — dotted lines
 *     too short to be prose (a "x = ......" answer line), a ruled table or
 *     graph, or a blank working space → "d".
 *   - Otherwise the crop carries no answer space at all (0455 prints its
 *     questions without one) → "t", sized from the marks.
 */
export function answerParts(images, dpi) {
  const k = dpi / 72;
  const parts = [];
  let label = { letter: null, roman: null };

  images.forEach((img, i) => {
    const events = img.lines.map((line) => ({ y: line.y * k, line })).sort((a, b) => a.y - b.y);

    let prevY = 0;
    for (const { y, line } of events) {
      label = nextLabel(label, line.text);
      for (const m of line.text.matchAll(MARK_RE)) {
        const markY = y + MARK_SLACK_PT * k;
        const within = (v) => v > prevY && v <= markY;
        const dots = img.dots.filter((d) => within(d.y));
        const long = dots.filter((d) => d.x1 - d.x0 >= LONG_LINE * img.w);
        const marks = Number(m[1]);
        const base = { i, l: labelOf(label), m: marks };

        if (long.length > 0 && long.length * 2 >= dots.length) {
          const spacing = long.length > 1 ? (long[long.length - 1].y - long[0].y) / (long.length - 1) : 20 * k;
          parts.push({
            ...base,
            y0: Math.round(Math.max(prevY, long[0].y - spacing * 0.75)),
            y1: Math.round(long[long.length - 1].y + 2 * k),
            k: 't',
            n: long.length,
          });
        } else {
          const content = [
            prevY,
            ...events.map((e) => e.y).filter(within),
            ...dots.map((d) => d.y),
            ...img.rules.filter(within),
          ].sort((a, b) => a - b);
          let gap = 0;
          for (let j = 1; j < content.length; j++) gap = Math.max(gap, content[j] - content[j - 1]);
          const wording = events
            .filter((e) => within(e.y))
            .map((e) => e.line.text)
            .join(' ');
          const onImage =
            dots.length > 0 ||
            img.rules.some(within) ||
            gap >= WORKING_SPACE_PT * k ||
            DRAW_WORDS.test(wording);
          parts.push({
            ...base,
            y0: Math.round(prevY),
            y1: Math.round(Math.min(img.h, markY)),
            k: onImage ? 'd' : 't',
            n: onImage ? 0 : Math.min(MAX_LINES, Math.max(2, marks * LINES_PER_MARK)),
          });
        }
        prevY = markY;
      }
    }
  });
  return parts;
}
