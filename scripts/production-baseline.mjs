#!/usr/bin/env node
// The production build the launch gate (BL-01) expects: the source commit of
// the newest deployment receipt committed under docs/history/.
//
// Every deployment already commits a receipt (RELEASE_*.md) with a
// "**Deployed <d> <Month> <yyyy> at <hh:mm[:ss]> UTC" headline and exactly one
// "| Source commit | `<40-hex>` ..." row. Reading the expected commit from
// those receipts means each deploy keeps the gate current with no hand edit.
//
// Invariants (fail closed with INVALID_PRODUCTION_BASELINE):
//   PB1 Receipts are read from the committed tree at HEAD, never from live
//       health, the working tree or the newest commit on main.
//   PB2 A receipt counts only if it has exactly one Deployed headline and
//       exactly one complete 40-hex Source commit row; when its headline also
//       names "The deployed commit is `<sha>`", the two must agree.
//   PB3 The expected commit is the Source commit of the receipt with the latest
//       Deployed time. A tie at that time with a different commit is refused.
//   PB4 A receipt dated (by file name) on or after the newest deployment's UTC
//       day that cannot be read under PB2 is refused, so a malformed new
//       receipt never silently leaves the gate on an older build.
//   PB5 When the newest receipt names a Previous production and an older
//       receipt exists, it must equal the source of the next-newest receipt
//       (no deployment receipt is missing between them).
//   PB6 The expected commit must exist and be an ancestor of HEAD.
//   PB7 Merged but undeployed work has no receipt and is never expected.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL, fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const SHA = /^[a-f0-9]{40}$/;
const HISTORY = 'docs/history/';
const RECEIPT_FILE =
  /^docs\/history\/RELEASE_[A-Z0-9_]+_(\d{4}-\d{2}-\d{2})\.md$/;
const DEPLOYED =
  /^\*\*Deployed (\d{1,2}) ([A-Z][a-z]+) (\d{4}) at (\d{2}):(\d{2})(?::(\d{2}))? UTC/gm;
const DEPLOYED_COMMIT = /The deployed commit is `([a-f0-9]{40})`/g;
const SOURCE_ROW = /^\| Source commit +\| `([a-f0-9]{40})`/gm;
const PREVIOUS_ROW = /^\| Previous production +\| `([a-f0-9]{40})`/gm;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const invalid = () => {
  throw new Error('INVALID_PRODUCTION_BASELINE');
};

/** Parse one receipt. Returns null when it has no Deployed headline. */
export function parseReceipt(path, text) {
  if (typeof path !== 'string' || typeof text !== 'string') invalid();
  const deployed = [...text.matchAll(DEPLOYED)];
  if (deployed.length === 0) return null;
  const sources = [...text.matchAll(SOURCE_ROW)];
  if (deployed.length !== 1 || sources.length !== 1) invalid();
  const [, day, monthName, year, hh, mm, ss = '00'] = deployed[0];
  const month = MONTHS.indexOf(monthName);
  if (month < 0) invalid();
  const deployedAt = Date.UTC(+year, month, +day, +hh, +mm, +ss);
  const check = new Date(deployedAt);
  if (
    !Number.isFinite(deployedAt) ||
    check.getUTCDate() !== +day ||
    check.getUTCMonth() !== month ||
    +hh > 23 ||
    +mm > 59 ||
    +ss > 59
  )
    invalid();
  const sourceCommit = sources[0][1];
  for (const [, named] of text.matchAll(DEPLOYED_COMMIT))
    if (named !== sourceCommit) invalid();
  const previous = [...text.matchAll(PREVIOUS_ROW)];
  if (previous.length > 1) invalid();
  return {
    path,
    sourceCommit,
    deployedAt: new Date(deployedAt).toISOString(),
    previousProduction: previous[0]?.[1] ?? null,
  };
}

/** Pick the newest deployment from [{ path, text }] receipts (PB2 to PB5). */
export function selectLatestDeployment(receipts) {
  if (!Array.isArray(receipts)) invalid();
  const parsed = [];
  const unreadable = [];
  for (const { path, text } of receipts) {
    const day = RECEIPT_FILE.exec(path)?.[1];
    if (!day) continue; // not a release receipt
    const value = parseReceipt(path, text);
    if (value) parsed.push(value);
    else unreadable.push(day);
  }
  if (parsed.length === 0) invalid();
  parsed.sort((a, b) => b.deployedAt.localeCompare(a.deployedAt));
  const [newest, next] = parsed;
  if (
    parsed.some(
      (r) =>
        r.deployedAt === newest.deployedAt &&
        r.sourceCommit !== newest.sourceCommit,
    )
  )
    invalid();
  const newestDay = newest.deployedAt.slice(0, 10);
  if (unreadable.some((day) => day >= newestDay)) invalid();
  if (
    next &&
    newest.previousProduction &&
    newest.previousProduction !== next.sourceCommit &&
    next.sourceCommit !== newest.sourceCommit
  )
    invalid();
  return newest;
}

async function git(args, cwd) {
  const { stdout } = await exec('git', args, {
    cwd,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout;
}

/** Read committed receipts at HEAD and return the newest deployment. */
export async function loadLatestDeployment({ cwd = root } = {}) {
  try {
    const names = (await git(['ls-tree', '--name-only', 'HEAD', HISTORY], cwd))
      .split('\n')
      .filter((name) => RECEIPT_FILE.test(name));
    const receipts = await Promise.all(
      names.map(async (path) => ({
        path,
        text: await git(['show', `HEAD:${path}`], cwd),
      })),
    );
    const newest = selectLatestDeployment(receipts);
    if (!SHA.test(newest.sourceCommit)) invalid();
    const type = (
      await git(['cat-file', '-t', newest.sourceCommit], cwd)
    ).trim();
    if (type !== 'commit') invalid();
    await git(
      ['merge-base', '--is-ancestor', newest.sourceCommit, 'HEAD'],
      cwd,
    );
    return newest;
  } catch {
    invalid();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  loadLatestDeployment().then(
    (value) => {
      if (process.argv.includes('--json'))
        console.log(JSON.stringify(value, null, 2));
      else {
        console.error(
          `expected build ${value.sourceCommit} from ${value.path} (deployed ${value.deployedAt})`,
        );
        console.log(value.sourceCommit);
      }
    },
    () => {
      console.error('INVALID_PRODUCTION_BASELINE');
      process.exitCode = 1;
    },
  );
}
