import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseReceipt,
  selectLatestDeployment,
  loadLatestDeployment,
} from '../scripts/production-baseline.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);

const receipt = ({
  at = '20 December 2026 at 20:16:14',
  source = A,
  headline = source,
  previous,
} = {}) =>
  [
    '# Release',
    '',
    `**Deployed ${at} UTC.** The deployed commit is \`${headline}\`, the merge.`,
    '',
    '| Item | Value |',
    '| ---- | ----- |',
    `| Source commit       | \`${source}\` on \`main\` |`,
    ...(previous
      ? [`| Previous production | \`${previous}\` on \`main\` |`]
      : []),
    '',
  ].join('\n');

const file = (name, day, opts) => ({
  path: `docs/history/RELEASE_${name}_${day}.md`,
  text: receipt(opts),
});

await test('PB2: a receipt yields its source commit and UTC deploy time', () => {
  assert.deepEqual(parseReceipt('x', receipt({ previous: B })), {
    path: 'x',
    sourceCommit: A,
    deployedAt: '2026-12-20T20:16:14.000Z',
    previousProduction: B,
  });
  // A minute-only headline is read as :00.
  assert.equal(
    parseReceipt('x', receipt({ at: '9 December 2026 at 12:21' })).deployedAt,
    '2026-12-09T12:21:00.000Z',
  );
  assert.equal(parseReceipt('x', '# old receipt, no headline\n'), null);
});

await test('PB2: malformed or self-contradicting receipts are refused', () => {
  for (const text of [
    receipt({ headline: B }), // headline and table disagree
    receipt({ at: '31 February 2026 at 10:00:00' }),
    receipt({ at: '20 Decembre 2026 at 10:00:00' }),
    receipt({ at: '20 December 2026 at 25:00:00' }),
    receipt().replace(/^\| Source commit.*$/m, ''), // no source row
    receipt().replace(A + '` on', A.slice(0, 7) + '` on'), // short source
    receipt() + `\n| Source commit | \`${B}\` |\n`, // two source rows
    receipt() + '\n**Deployed 21 December 2026 at 01:00:00 UTC.**\n',
  ])
    assert.throws(() => parseReceipt('x', text), /INVALID_PRODUCTION_BASELINE/);
});

await test('PB3/PB7: the newest Deployed time wins, not the file name or list order', () => {
  const receipts = [
    file('NEWEST', '2026-12-20', {
      at: '20 December 2026 at 20:16:14',
      source: A,
      previous: C,
    }),
    file('LATE_NAME_EARLY_DEPLOY', '2026-12-20', {
      at: '20 December 2026 at 17:32:10',
      source: C,
      previous: B,
    }),
    file('OLD', '2026-12-14', {
      at: '14 December 2026 at 23:38:08',
      source: B,
    }),
    { path: 'docs/history/NOTES.md', text: 'not a receipt' },
    {
      path: 'docs/history/RELEASE_LEGACY_2026-11-07.md',
      text: '# no headline',
    },
  ];
  for (const order of [receipts, [...receipts].reverse()])
    assert.equal(selectLatestDeployment(order).sourceCommit, A);
});

await test('PB3/PB4/PB5: ambiguous, broken-new and gapped histories fail closed', () => {
  const old = file('OLD', '2026-12-14', {
    at: '14 December 2026 at 23:38:08',
    source: B,
  });
  for (const receipts of [
    [],
    [{ path: 'docs/history/RELEASE_LEGACY_2026-11-07.md', text: '# none' }],
    // PB3 tie with different commits
    [
      old,
      file('X', '2026-12-20', {
        at: '20 December 2026 at 20:00:00',
        source: A,
      }),
      file('Y', '2026-12-20', {
        at: '20 December 2026 at 20:00:00',
        source: C,
      }),
    ],
    // PB4 a same-day receipt without a readable headline
    [
      old,
      file('NEW', '2026-12-20', {
        at: '20 December 2026 at 20:00:00',
        source: A,
        previous: B,
      }),
      {
        path: 'docs/history/RELEASE_BROKEN_2026-12-20.md',
        text: '# Deployed today, no headline',
      },
    ],
    // PB5 the newest names a predecessor with no receipt
    [
      old,
      file('NEW', '2026-12-20', {
        at: '20 December 2026 at 20:00:00',
        source: A,
        previous: C,
      }),
    ],
  ])
    assert.throws(
      () => selectLatestDeployment(receipts),
      /INVALID_PRODUCTION_BASELINE/,
    );
  // A redeploy of the same commit is not a gap.
  assert.equal(
    selectLatestDeployment([
      file('FIRST', '2026-12-20', {
        at: '20 December 2026 at 10:00:00',
        source: A,
        previous: B,
      }),
      file('AGAIN', '2026-12-20', {
        at: '20 December 2026 at 11:00:00',
        source: A,
        previous: A,
      }),
    ]).sourceCommit,
    A,
  );
});

await test('PB1/PB6: the repository resolves a real, ancestor commit from its newest receipt', async () => {
  const value = await loadLatestDeployment();
  assert.match(value.sourceCommit, /^[a-f0-9]{40}$/);
  assert.match(
    value.path,
    /^docs\/history\/RELEASE_[A-Z0-9_]+_\d{4}-\d{2}-\d{2}\.md$/,
  );
  // Regression for issue #255: the 14 December build has been superseded by
  // later receipts and must never be the expectation again.
  assert.notEqual(
    value.sourceCommit,
    'e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3',
  );
  if (value.previousProduction)
    assert.notEqual(value.sourceCommit, value.previousProduction);
});

await test('PB6: a directory that is not this repository is refused', async () => {
  const { tmpdir } = await import('node:os');
  await assert.rejects(
    loadLatestDeployment({ cwd: tmpdir() }),
    /INVALID_PRODUCTION_BASELINE/,
  );
});
