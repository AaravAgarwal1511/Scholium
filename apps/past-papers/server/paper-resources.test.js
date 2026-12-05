import { describe, expect, it } from 'vitest';
import {
  calculatorRule,
  newestPaper,
  pageResource,
  paperKey,
  parseBbox,
  resourceCrop,
  rotateCropClockwise,
} from './paper-resources.js';

const word = (x0, y0, x1, y1, text) => ({ x0, y0, x1, y1, text });
const A4 = { w: 595, h: 842 };

describe('newestPaper', () => {
  it('picks the latest session, then the highest variant', () => {
    expect(paperKey('June2024-42.pdf')).toEqual([2024, 2, 2]);
    expect(paperKey('notes.pdf')).toBeNull();
    expect(newestPaper(['June2025-43.pdf', 'November2024-43.pdf', 'March2025-42.pdf', 'June2025-41.pdf', 'x.pdf'])).toBe(
      'June2025-43.pdf',
    );
    expect(newestPaper(['readme.txt'])).toBeNull();
  });
});

describe('calculatorRule', () => {
  it('reads each of the front-page wordings', () => {
    expect(calculatorRule('● You may use a calculator.')).toBe('scientific');
    expect(calculatorRule('You should use a scientific\ncalculator where appropriate.')).toBe('scientific');
    expect(calculatorRule('You should use a graphic display calculator where appropriate.')).toBe('graphic');
    expect(calculatorRule('Calculators must not be used in this paper.')).toBe('none');
    expect(calculatorRule('Answer all questions.')).toBeNull();
  });
});

describe('parseBbox', () => {
  it('reads pages and words, decoding entities', () => {
    const html = `<doc><page width="595.3" height="841.9">
      <word xMin="10.5" yMin="20" xMax="30" yMax="31">A&amp;B</word>
      <word xMin="40" yMin="20" xMax="60" yMax="31">x</word>
    </page><page width="100" height="200"></page></doc>`;
    const pages = parseBbox(html);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatchObject({ w: 595.3, h: 841.9 });
    expect(pages[0].words[0]).toEqual({ x0: 10.5, y0: 20, x1: 30, y1: 31, text: 'A&B' });
    expect(pages[1].words).toEqual([]);
  });
});

describe('pageResource and resourceCrop', () => {
  it('crops a formula list to its content, below its heading, clear of the page furniture', () => {
    const page = {
      ...A4,
      words: [
        word(89, 18, 147, 28, '0000800000002'), // barcode
        word(294, 36, 300, 51, '2'), // page number
        word(250, 70, 270, 82, 'List'),
        word(272, 70, 282, 82, 'of'),
        word(284, 70, 330, 82, 'formulas'),
        word(50, 120, 200, 132, 'Area'),
        word(400, 600, 520, 612, 'A=πr²'),
        word(580, 300, 590, 340, 'MARGIN'), // margin strip
        word(49, 797, 55, 807, '©'),
      ],
    };
    const found = pageResource(page);
    expect(found.kind).toBe('formulae');
    const crop = resourceCrop(page, found);
    expect(crop.rotated).toBe(false);
    expect(crop.y0).toBeGreaterThanOrEqual(58);
    expect(crop.y0).toBeLessThan(70);
    expect(crop.x0).toBeLessThan(50);
    expect(crop.x1).toBeGreaterThan(520);
    expect(crop.x1).toBeLessThan(580);
    expect(crop.y1).toBeGreaterThan(612);
    expect(crop.y1).toBeLessThan(797);
  });

  it('keeps a formula-list heading printed high on the page', () => {
    const page = {
      ...A4,
      words: [
        word(250, 44, 270, 56, 'List'),
        word(272, 44, 282, 56, 'of'),
        word(284, 44, 330, 56, 'formulas'),
        word(50, 120, 200, 132, 'Area'),
      ],
    };
    expect(resourceCrop(page, pageResource(page)).y0).toBe(43);
  });

  it('finds the Periodic Table printed sideways', () => {
    const tall = (x, y, text) => word(x, y, x + 10, y + 8 * text.length, text);
    const page = {
      ...A4,
      words: [
        tall(60, 400, 'The'),
        tall(60, 430, 'Periodic'),
        tall(60, 500, 'Table'),
        tall(60, 545, 'of'),
        tall(60, 565, 'Elements'),
        tall(200, 100, 'hydrogen'),
        tall(500, 700, 'oganesson'),
      ],
    };
    const found = pageResource(page);
    expect(found.kind).toBe('periodic');
    const crop = resourceCrop(page, found);
    expect(crop.rotated).toBe(true);
    // Turned upright, the page is 842 wide and 595 tall.
    const upright = rotateCropClockwise(crop, page);
    expect(upright.x1 - upright.x0).toBeCloseTo(crop.y1 - crop.y0);
    expect(upright.y1 - upright.y0).toBeCloseTo(crop.x1 - crop.x0);
    expect(upright.x0).toBeCloseTo(842 - crop.y1);
  });

  it('ignores ordinary question pages', () => {
    expect(pageResource({ ...A4, words: [word(50, 100, 80, 110, 'Calculate'), word(90, 100, 120, 110, 'the')] })).toBeNull();
  });
});
