#!/usr/bin/env node

/**
 * Render every question as its own image(s), for Mock Space's question canvas.
 *
 *   pnpm images:questions --out <dir> [--subject 0607,0625] [--dpi 200] [--force]
 *
 * Reads the local source tree (PAST_PAPERS_BASE, the same folder the dev server's
 * local loader uses): for each `<subject>/Paper <n>/questions_classified.csv`,
 * every question id is located with `questionCropsByExam` — the exact crop
 * pipeline the PDF composer uses, so an image shows precisely what a generated
 * paper shows. Each crop is rendered with poppler's `pdftoppm`
 * (`brew install poppler`).
 *
 * A question that runs over several source pages becomes several images,
 * `<id>-1.jpg`, `<id>-2.jpg`, … in reading order. Output:
 *
 *   <out>/<subject>/<id>-<n>.jpg
 *   <out>/<subject>/manifest.json   { version: 2, dpi, questions: { <id>: { o, img: [{ f, w, h }], p | mcq } } }
 *
 * `p` lists where each sub-part is answered — a text box beside it, or written on
 * the image — read from a grayscale render plus the crop's text (see
 * server/answer-layout.js). A multiple-choice component carries `mcq: 1` instead.
 *
 * The manifest carries each image's pixel size so Mock Space can lay the canvas
 * out before any image has loaded, and `o` — the question's position in the
 * composer's own order (component, then exam date, then question number) — so
 * any set of ids can be shown in exactly the order a generated PDF shows them. Existing images are kept unless --force, so a
 * rerun only renders what is missing; the manifest is always rewritten.
 */

import { execFile } from 'child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const run = promisify(execFile);

// ---- args -------------------------------------------------------------------

function parseArgs(argv) {
  const args = { subjects: null, out: null, dpi: 200, force: false, concurrency: os.cpus().length };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = argv[++i];
    else if (a === '--subject') args.subjects = new Set(argv[++i].split(','));
    else if (a === '--dpi') args.dpi = Number(argv[++i]);
    else if (a === '--concurrency') args.concurrency = Number(argv[++i]);
    else if (a === '--force') args.force = true;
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

// loaders.js reads PAST_PAPERS_BASE at import time, so import after the check.
const { compareQ, isMcqComponent, paperSortKey, questionCropsByExam } = await import('../server/compose-pdf.js');
const { answerParts, findDottedLines, findRules, parsePgm } = await import('../server/answer-layout.js');
const { createLocalLoader } = await import('../server/loaders.js');

// ---- csv --------------------------------------------------------------------

// RFC 4180-ish: quoted fields may hold commas and doubled quotes. The classified
// CSVs quote sub-topics like "Profit, loss and percentages".
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

function readQuestionRows(csvPath) {
  return parseCsv(readFileSync(csvPath, 'utf-8')).map((r) => ({
    id: r['ID'],
    paper: r['Paper (Month-Year-TZ)'],
    question_number: r['Question Number'],
  }));
}

// ---- rendering --------------------------------------------------------------

async function pool(tasks, limit) {
  let next = 0;
  let failed = 0;
  async function worker() {
    while (next < tasks.length) {
      const task = tasks[next++];
      try {
        await task();
      } catch (err) {
        failed++;
        console.error(`  ❌ ${err.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return failed;
}

// Points → pixels at the render resolution. pdftoppm's -x/-y/-W/-H are pixel
// offsets into the page rendered at -r, measured from the visual top-left —
// the same origin and orientation as the crop specs.
function cropPixels(crop, dpi) {
  const k = dpi / 72;
  const yBot = crop.yBot ?? crop.visH;
  return {
    x: 0,
    y: Math.round(crop.yTop * k),
    w: Math.round(crop.visW * k),
    h: Math.max(1, Math.round((yBot - crop.yTop) * k)),
  };
}

async function renderCrop(pdfPath, crop, dpi, outFile) {
  const px = cropPixels(crop, dpi);
  const prefix = outFile.replace(/\.jpg$/, '');
  await run('pdftoppm', [
    '-jpeg', '-jpegopt', 'quality=85', '-singlefile',
    '-r', String(dpi),
    '-f', String(crop.page), '-l', String(crop.page),
    '-x', String(px.x), '-y', String(px.y), '-W', String(px.w), '-H', String(px.h),
    pdfPath, prefix,
  ]);
  return px;
}

/** The same crop as a grayscale bitmap, for answer-part detection. */
async function grayCrop(pdfPath, crop, dpi) {
  const px = cropPixels(crop, dpi);
  const { stdout } = await run(
    'pdftoppm',
    [
      '-gray', '-singlefile',
      '-r', String(dpi),
      '-f', String(crop.page), '-l', String(crop.page),
      '-x', String(px.x), '-y', String(px.y), '-W', String(px.w), '-H', String(px.h),
      pdfPath,
    ],
    { encoding: 'buffer', maxBuffer: 1 << 28 },
  );
  return parsePgm(stdout);
}

/** Answer parts for one question: where each sub-part is answered (see answer-layout.js). */
async function questionParts(pdfPath, crops, dpi) {
  const images = [];
  for (const crop of crops) {
    const img = await grayCrop(pdfPath, crop, dpi);
    images.push({ w: img.w, h: img.h, lines: crop.lines, dots: findDottedLines(img), rules: findRules(img) });
  }
  return answerParts(images, dpi);
}

// ---- main -------------------------------------------------------------------

const subjectDirs = readdirSync(BASE, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /^\d{4} /.test(e.name))
  .map((e) => ({ code: e.name.slice(0, 4), dir: path.join(BASE, e.name) }))
  .filter((s) => !args.subjects || args.subjects.has(s.code))
  .sort((a, b) => a.code.localeCompare(b.code));

let totalQuestions = 0;
let totalImages = 0;
let totalMissing = 0;
let totalFailed = 0;

for (const { code, dir } of subjectDirs) {
  const outDir = path.join(args.out, code);
  mkdirSync(outDir, { recursive: true });
  const loader = createLocalLoader(code);
  const manifest = {};
  const order = [];
  const missing = [];
  const tasks = [];

  const paperDirs = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^Paper \d+$/.test(e.name))
    .map((e) => path.join(dir, e.name))
    .filter((p) => existsSync(path.join(p, 'questions_classified.csv')))
    .sort();

  for (const paperDir of paperDirs) {
    const rows = readQuestionRows(path.join(paperDir, 'questions_classified.csv'));
    for await (const exam of questionCropsByExam(rows, code, loader)) {
      const pdfPath = path.join(paperDir, 'questions', `${exam.stem}.pdf`);
      const examKey = exam.meta ? paperSortKey(exam.meta) : [Infinity, Infinity, Infinity];
      for (const { id, qNum, crops } of exam.questions) {
        order.push({ id, paperNum: exam.paperNum, examKey, qNum });
        if (crops.length === 0) {
          missing.push(`${id} (${exam.stem})`);
          continue;
        }
        const mcq = isMcqComponent(code, exam.paperNum);
        const entry = { mcq, parts: [] };
        if (!mcq) {
          tasks.push(async () => {
            entry.parts = await questionParts(pdfPath, crops, args.dpi);
          });
        }
        entry.img = crops.map((crop, i) => {
          const f = `${id}-${i + 1}.jpg`;
          const file = path.join(outDir, f);
          const px = cropPixels(crop, args.dpi);
          if (args.force || !existsSync(file)) {
            tasks.push(() => renderCrop(pdfPath, crop, args.dpi, file));
          }
          return { f, w: px.w, h: px.h };
        });
        manifest[id] = entry;
      }
    }
  }

  // The composer orders by exam date, then question number within an exam
  // (renderSection); a selection never mixes components, but keep them apart.
  order.sort((a, b) => {
    if (a.paperNum !== b.paperNum) return a.paperNum - b.paperNum;
    for (let i = 0; i < 3; i++) {
      if (a.examKey[i] !== b.examKey[i]) return a.examKey[i] - b.examKey[i];
    }
    return compareQ(a.qNum, b.qNum);
  });
  const position = new Map(order.map((q, i) => [q.id, i]));
  const ids = Object.keys(manifest).sort();
  console.log(`📄 ${code}: ${ids.length} questions, ${tasks.length} render tasks`);
  const failed = await pool(tasks, args.concurrency);

  writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify({
      version: 2,
      dpi: args.dpi,
      questions: Object.fromEntries(
        ids.map((id) => {
          const { img, mcq, parts } = manifest[id];
          return [id, { o: position.get(id), img, ...(mcq ? { mcq: 1 } : { p: parts }) }];
        }),
      ),
    }),
  );
  if (missing.length) {
    console.warn(`  ⚠️  ${missing.length} question(s) had nothing to crop: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''}`);
  }

  totalQuestions += ids.length;
  totalImages += ids.reduce((n, id) => n + manifest[id].img.length, 0);
  totalMissing += missing.length;
  totalFailed += failed;
}

console.log(
  `✅ ${totalQuestions} questions → ${totalImages} images in ${args.out}` +
    (totalMissing ? `, ${totalMissing} with no crop` : '') +
    (totalFailed ? `, ${totalFailed} render failures` : ''),
);
if (totalFailed) process.exit(1);
