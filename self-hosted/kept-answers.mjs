// Answers of the public maps, kept a few days so that a second try asks only for what is missing
// (tests in tests/kept-answers.test.mjs):
//  KA1 only what a public map sent is kept, under a name made from its address. The addresses hold a
//      rounded place and boxes of a watershed, never a co-op, a person or their land;
//  KA2 an answer is kept only after it was read without error, whole or not at all, for `days`;
//  KA3 trouble with the folder never stops a drawing: it only means asking again.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export function keptAnswers(folder, { days = 3, now = Date.now } = {}) {
  const old = days * 86_400_000, file = (url) => resolve(folder, `${createHash('sha256').update(url).digest('hex')}.answer`);
  return {
    async get(url) { try { const path = file(url); return now() - (await stat(path)).mtimeMs < old ? new Uint8Array(await readFile(path)) : null; } catch { return null; } },
    async put(url, body) { try { await mkdir(folder, { recursive: true, mode: 0o700 }); const temp = resolve(folder, `.${randomUUID()}.tmp`); await writeFile(temp, body, { mode: 0o600 }); await rename(temp, file(url)); } catch { /* KA3 */ } },
    async tidy() { for (const name of await readdir(folder).catch(() => [])) try { const path = resolve(folder, name); if (now() - (await stat(path)).mtimeMs >= old) await unlink(path); } catch { /* gone already */ } },
  };
}
