import { describe, expect, it } from 'vitest';
import { answerParts, findDottedLines, findRules, parsePgm } from './answer-layout.js';

const DPI = 200;
const K = DPI / 72;

function blank(w, h) {
  return { w, h, data: new Uint8Array(w * h).fill(255) };
}
function rect(img, x0, y0, x1, y1) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data[y * img.w + x] = 0;
}
/** A row of 3×3 dots every 7 px, like a printed dotted answer line at 200 dpi. */
function dots(img, y, x0, x1) {
  for (let x = x0; x + 3 <= x1; x += 7) rect(img, x, y - 1, x + 3, y + 2);
}
/** A block of "text": vertical strokes, so every row through it is busy above and below. */
function text(img, y, x0, x1) {
  for (let x = x0; x + 2 <= x1; x += 6) rect(img, x, y - 12, x + 2, y + 3);
}

describe('parsePgm', () => {
  it('reads a binary PGM header and pixels', () => {
    const header = Buffer.from('P5\n# comment\n3 2\n255\n');
    const pixels = Buffer.from([0, 1, 2, 3, 4, 5]);
    const img = parsePgm(Buffer.concat([header, pixels]));
    expect([img.w, img.h]).toEqual([3, 2]);
    expect([...img.data]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('refuses anything else', () => {
    expect(() => parsePgm(Buffer.from('P6\n1 1\n255\n\0\0\0'))).toThrow(/PGM/);
  });
});

describe('findDottedLines', () => {
  it('finds a dotted line and its extent', () => {
    const img = blank(1000, 200);
    dots(img, 100, 200, 950);
    const [line, ...rest] = findDottedLines(img);
    expect(rest).toEqual([]);
    expect(line.y).toBe(100);
    expect(line.x0).toBe(200);
    expect(line.x1).toBeGreaterThan(940);
  });

  it('does not mistake a row through text for dots', () => {
    const img = blank(1000, 200);
    text(img, 100, 100, 900);
    expect(findDottedLines(img)).toEqual([]);
  });

  it('ignores a solid rule', () => {
    const img = blank(1000, 200);
    rect(img, 100, 100, 900, 102);
    expect(findDottedLines(img)).toEqual([]);
    expect(findRules(img)).toEqual([101]);
  });
});

describe('answerParts', () => {
  // Image coordinates: a mark "[n]" printed on the baseline at `y` px.
  const markLine = (y, marks, prefix = '') => ({ y: y / K, text: `${prefix}[${marks}]` });

  it('makes long dotted lines a text answer covering them', () => {
    const img = blank(1654, 800);
    for (const y of [200, 270, 340]) dots(img, y, 260, 1500);
    const parts = answerParts(
      [{ w: img.w, h: img.h, lines: [{ y: 60 / K, text: '3(a)Define the term.' }, markLine(340, 2)], dots: findDottedLines(img), rules: findRules(img) }],
      DPI,
    );
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ i: 0, k: 't', n: 3, l: '(a)', m: 2, y1: 340 + Math.round(2 * K) });
    expect(parts[0].y0).toBeLessThan(200);
  });

  it('sends a short answer line, a table, and working space to the image', () => {
    const img = blank(1654, 1600);
    dots(img, 300, 1100, 1450); // "x = ........" (a)
    rect(img, 260, 500, 1100, 503); // table (b)
    rect(img, 260, 700, 1100, 703);
    const lines = [
      { y: 40 / K, text: '(a)Work out x.' },
      markLine(300, 2),
      { y: 420 / K, text: '(b)Convert the values in the table.' },
      markLine(760, 3),
      { y: 860 / K, text: '(c)Solve the equation.' },
      markLine(1500, 4), // long blank working space above
    ];
    const parts = answerParts([{ w: img.w, h: img.h, lines, dots: findDottedLines(img), rules: findRules(img) }], DPI);
    expect(parts.map((p) => [p.l, p.k])).toEqual([
      ['(a)', 'd'],
      ['(b)', 'd'],
      ['(c)', 'd'],
    ]);
  });

  it('gives a part with no answer space at all a text box sized by its marks', () => {
    const img = blank(1654, 120);
    const parts = answerParts(
      [{ w: img.w, h: img.h, lines: [{ y: 60 / K, text: '(a)Define a capital good.[2]' }], dots: [], rules: [] }],
      DPI,
    );
    expect(parts).toEqual([expect.objectContaining({ k: 't', n: 4, l: '(a)', m: 2 })]);
  });

  it('sends wording about a figure or graph to the image', () => {
    const img = blank(1654, 120);
    const parts = answerParts(
      [{ w: img.w, h: img.h, lines: [{ y: 60 / K, text: '(d)Sketch a line on the graph in Fig. 3.1.[2]' }], dots: [], rules: [] }],
      DPI,
    );
    expect(parts[0].k).toBe('d');
  });

  it('reads (c)(i), (ii) and a real letter (i) after (h)', () => {
    const img = blank(1654, 2000);
    const lines = [
      { y: 100 / K, text: '(c)(i)First' },
      markLine(200, 1),
      { y: 300 / K, text: '(ii)Second' },
      markLine(400, 1),
      { y: 500 / K, text: '(h)Eighth' },
      markLine(600, 1),
      { y: 700 / K, text: '(i)Ninth' },
      markLine(800, 1),
    ];
    const parts = answerParts([{ w: img.w, h: img.h, lines, dots: [], rules: [] }], DPI);
    expect(parts.map((p) => p.l)).toEqual(['(c)(i)', '(c)(ii)', '(h)', '(i)']);
  });

  it('carries labels across images and has no parts without a mark', () => {
    const a = { w: 100, h: 100, lines: [{ y: 10, text: '(b)Start' }], dots: [], rules: [] };
    const b = { w: 100, h: 100, lines: [{ y: 10, text: 'continued[3]' }], dots: [], rules: [] };
    expect(answerParts([a, b], DPI)).toEqual([expect.objectContaining({ i: 1, l: '(b)', m: 3 })]);
    expect(answerParts([a], DPI)).toEqual([]);
  });
});
