#!/usr/bin/env node

/**
 * Load build-question-images.js output into the LOCAL Supabase stack, so Mock
 * Space's question canvas works in dev without touching R2.
 *
 *   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=<local key> \
 *     node scripts/upload-question-images-local.js <images dir>
 *
 * Creates a public `question-images` bucket and uploads <dir>/<subject>/* to
 * <subject>/* in it — the same layout production serves from R2. Refuses any
 * URL that is not localhost: production images live in R2, never in Supabase.
 * Re-running overwrites (upsert), so it is safe after a regeneration.
 */

import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

const BUCKET = 'question-images';
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dir = process.argv[2];

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  console.error(`❌ SUPABASE_URL must be the local stack (got "${url}").`);
  process.exit(1);
}
if (!key || !dir) {
  console.error('usage: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… upload-question-images-local.js <dir>');
  process.exit(1);
}

const headers = { apikey: key, Authorization: `Bearer ${key}` };

const created = await fetch(`${url}/storage/v1/bucket`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
});
if (!created.ok && created.status !== 409) {
  const body = await created.text();
  if (!/already exists/i.test(body)) throw new Error(`Could not create bucket: ${created.status} ${body}`);
}

const files = [];
for (const subject of readdirSync(dir)) {
  const sub = path.join(dir, subject);
  if (!statSync(sub).isDirectory()) continue;
  for (const f of readdirSync(sub)) files.push(`${subject}/${f}`);
}

const contentType = (f) => (f.endsWith('.json') ? 'application/json' : 'image/jpeg');
let done = 0;
let failed = 0;
let next = 0;
async function worker() {
  while (next < files.length) {
    const rel = files[next++];
    const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${rel}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': contentType(rel), 'x-upsert': 'true' },
      body: readFileSync(path.join(dir, rel)),
    });
    if (!res.ok) {
      failed++;
      console.error(`  ❌ ${rel}: ${res.status} ${(await res.text()).slice(0, 120)}`);
    }
    if (++done % 2000 === 0) console.log(`  ${done}/${files.length}`);
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
console.log(`✅ uploaded ${files.length - failed}/${files.length} files to ${BUCKET}`);
if (failed) process.exit(1);
