#!/usr/bin/env node

/**
 * Render each component's printed reference material — the list of formulas,
 * the Periodic Table — for Mock Space's Resources panel, and record whether the
 * component allows a calculator.
 *
 *   pnpm images:resources --out <dir> [--subject 0620,0607] [--dpi 200]
 *
 * For every `<subject>/Paper <n>/questions/`, the newest session paper is read
 * (its layout is the current one): the front page says whether a calculator is
 * allowed, and any page headed "List of formulas" or "The Periodic Table of
 * Elements" is cropped to its content and rendered with poppler's `pdftoppm`.
 * The Periodic Table is printed sideways, so its page is turned upright first.
 * See server/paper-resources.js. Output, beside build-question-images.js's:
 *
 *   <out>/<subject>/res-P<n>-<kind>.jpg
 *   <out>/<subject>/resources.json
 *     { version: 1, dpi, papers: { "<n>": { calc: "none"|"scientific"|"graphic"|null, src, items: [{ k, t, f, w, h }] } } }
 */

import { execFile } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { degrees, PDFDocument } from 'pdf-lib';
import {
  calculatorRule,
  newestPaper,
  pageResource,
  parseBbox,
  RESOURCE_KINDS,
  resourceCrop,
  rotateCropClockwise,
} from '../server/paper-resources.js';

const run = promisify(execFile);

function parseArgs(argv) {
  const args = { subjects: null, out: null, dpi: 200 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = argv[++i];
    else if (a === '--subject') args.subjects = new Set(argv[++i].split(','));
    else if (a === '--dpi') args.dpi = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!args.out) throw new Error('--out <dir> is required');
  if (!(args.dpi > 0)) throw new Error('--dpi must be a positive number');
  return args;
}

const args = parseArgs(process.argv.slice(2));
const BASE = process.env.PAST_PAPERS_BASE;
if (!BASE || !existsSync(BASE)) {
  console.error('❌ Set PAST_PAPERS_BASE to the local past-papers source folder.');
  process.exit(1);
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'paper-resources-'));
const tmpFiles = [];

/** One page of `pdfPath` as its own PDF, turned a quarter clockwise. */
async function rotatedPage(pdfPath, pageNum) {
  const src = await PDFDocument.load(readFileSync(pdfPath), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(src, [pageNum - 1]);
  page.setRotation(degrees((page.getRotation().angle + 90) % 360));
  out.addPage(page);
  const file = path.join(tmp, `rot-${tmpFiles.length}.pdf`);
  writeFileSync(file, await out.save());
  tmpFiles.push(file);
  return file;
}

async function render(pdfPath, pageNum, crop, dpi, outFile) {
  const k = dpi / 72;
  const px = {
    x: Math.round(crop.x0 * k),
    y: Math.round(crop.y0 * k),
    w: Math.round((crop.x1 - crop.x0) * k),
    h: Math.round((crop.y1 - crop.y0) * k),
  };
  await run('pdftoppm', [
    '-jpeg', '-jpegopt', 'quality=85', '-singlefile',
    '-r', String(dpi),
    '-f', String(pageNum), '-l', String(pageNum),
    '-x', String(px.x), '-y', String(px.y), '-W', String(px.w), '-H', String(px.h),
    pdfPath, outFile.replace(/\.jpg$/, ''),
  ]);
  return px;
}

const subjectDirs = readdirSync(BASE, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /^\d{4} /.test(e.name))
  .map((e) => ({ code: e.name.slice(0, 4), dir: path.join(BASE, e.name) }))
  .filter((s) => !args.subjects || args.subjects.has(s.code))
  .sort((a, b) => a.code.localeCompare(b.code));

try {
  for (const { code, dir } of subjectDirs) {
    const outDir = path.join(args.out, code);
    mkdirSync(outDir, { recursive: true });
    const papers = {};

    const paperDirs = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^Paper \d+$/.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const e of paperDirs) {
      const paperNum = e.name.slice('Paper '.length);
      const qDir = path.join(dir, e.name, 'questions');
      if (!existsSync(qDir)) continue;
      const file = newestPaper(readdirSync(qDir));
      if (!file) continue;
      const pdfPath = path.join(qDir, file);

      const { stdout } = await run('pdftotext', ['-bbox', pdfPath, '-'], { maxBuffer: 1 << 28 });
      const pages = parseBbox(stdout);
      const front = pages[0]?.words.map((w) => w.text).join(' ') ?? '';
      const entry = { calc: calculatorRule(front), src: file.replace(/\.pdf$/, ''), items: [] };

      const seen = new Set();
      for (let i = 0; i < pages.length; i++) {
        const found = pageResource(pages[i]);
        if (!found || seen.has(found.kind)) continue;
        const crop = resourceCrop(pages[i], found);
        if (!crop) continue;
        seen.add(found.kind);
        const f = `res-P${paperNum}-${found.kind}.jpg`;
        const outFile = path.join(outDir, f);
        const px = crop.rotated
          ? await render(await rotatedPage(pdfPath, i + 1), 1, rotateCropClockwise(crop, pages[i]), args.dpi, outFile)
          : await render(pdfPath, i + 1, crop, args.dpi, outFile);
        entry.items.push({ k: found.kind, t: RESOURCE_KINDS[found.kind].title, f, w: px.w, h: px.h });
      }
      papers[paperNum] = entry;
      const listed = entry.items.map((it) => it.k).join(', ') || 'none';
      console.log(`  ${code} P${paperNum} (${file}): calculator ${entry.calc}, resources: ${listed}`);
    }

    writeFileSync(path.join(outDir, 'resources.json'), JSON.stringify({ version: 1, dpi: args.dpi, papers }));
  }
} finally {
  for (const f of tmpFiles) unlinkSync(f);
  rmdirSync(tmp);
}
