// Crown trees in the corridor are never cut (lib/woodland-no-cut.mjs, NC1-NC5). Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LIGHT_INTENSITIES } from '@viridis/dfm-core';
import { applyCommand, memberView, newWorkspace } from '../lib/network.mjs';
import { previewTreatmentCheck } from '../lib/woodland.mjs';
import { featureProblems } from '../lib/woodland-editor.mjs';
import {
  NO_CUT_BASIS,
  CROWN_CUT_INTENSITIES,
  NO_CUT_RULE,
  corridorCareIntensities,
  noCutProblems,
} from '../lib/woodland-no-cut.mjs';

process.env.VERGE_WOODLAND_DFM = '1';
const owner = {
  id: 'user-owner',
  email: 'o@example.org',
  displayName: 'Founding steward',
};
const reviewer = {
  id: 'user-reviewer',
  email: 'r@example.org',
  displayName: 'Review steward',
};
const member = {
  id: 'user-member',
  email: 'm@example.org',
  displayName: 'Member',
};

// Two cores joined by one 120 m corridor, 2 km across, at the equator (metres to degrees).
const D = 1 / 111_320;
const pt = (x, y) => [x * D, y * D];
const rect = (x0, y0, x1, y1) => ({
  type: 'Polygon',
  coordinates: [[pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1), pt(x0, y0)]],
});
const F = (geometry, properties) => ({ type: 'Feature', geometry, properties });
const layers = {
  coreAreas: [
    F(rect(0, 300, 400, 700), {
      dfm_id: 'core-A',
      core_class: 'old-growth-candidate',
    }),
    F(rect(1600, 300, 2000, 700), {
      dfm_id: 'core-B',
      core_class: 'old-growth-candidate',
    }),
  ],
  retained: [F(rect(400, 440, 1600, 560), { dfm_id: 'corridor-1' })],
  roads: [],
  water: [],
  crossings: [],
};
const params = {
  minWidthM: 100,
  minWidthSource: 'Co-op woodland policy (fixture)',
  roadWidthM: 6,
};
const across = rect(700, 300, 800, 800); // crosses the whole corridor
const outside = rect(1100, 700, 1400, 950); // working woods beside it
const unit = (geometry, properties) =>
  F(geometry, { dfm_id: 'unit-1', ...properties });

function coop() {
  let s = newWorkspace(
    {
      name: 'No-cut co-op',
      region: 'Synthetic',
      summary: 'Synthetic test only',
      displayName: owner.displayName,
    },
    owner,
    1,
    'coop',
  );
  let n = 1;
  const f = {
    get s() {
      return s;
    },
    run(op, payload = {}, actor = owner, now = 100) {
      const id = `record-${n++}`;
      s = applyCommand(s, actor, { op, payload }, now, id);
      return id;
    },
  };
  f.run('update_coop', {
    name: s.name,
    region: s.region,
    summary: s.summary,
    visibility: 'public',
  });
  for (const [user, role] of [
    [reviewer, 'steward'],
    [member, null],
  ]) {
    const id = f.run('request_membership', { name: user.displayName }, user);
    f.run('member_status', { id, status: 'active' });
    if (role) f.run('member_role', { id, role });
  }
  f.project = f.run('create_project', {
    name: 'North woodlot',
    summary: 'Keep old-growth candidates linked.',
    region: 'Synthetic',
    kind: 'woodland',
  });
  const v = f.run('save_woodland_layers', {
    projectId: f.project,
    layers,
    params,
    notes: 'Fixture',
  });
  f.run(
    'review_woodland_layers',
    { id: v, decision: 'approve', note: 'Checked' },
    reviewer,
  );
  f.plan = (treatments, actor = member) =>
    f.run(
      'submit_treatment_plan',
      {
        projectId: f.project,
        name: 'Winter harvest',
        period: '2027',
        treatments,
      },
      actor,
    );
  f.get = (id) => f.s.treatmentPlans.find((p) => p.id === id);
  return f;
}
const refuses = (fn, pattern, status) =>
  assert.throws(
    fn,
    (e) =>
      pattern.test(e.message) && (status === undefined || e.status === status),
  );

await test('NC1 a harvest that reaches into the corridor is blocked and nobody can let it through', () => {
  const f = coop();
  const id = f.plan([unit(across, { intensity: 'clearcut' })]);
  assert.equal(f.get(id).status, 'blocked');
  assert.equal(f.get(id).check.status, 'fail');
  for (const actor of [owner, reviewer]) {
    refuses(
      () =>
        f.run(
          'propose_plan_override',
          { id, reason: 'Storm salvage', days: 14 },
          actor,
        ),
      /no longer be put to an override vote/,
      409,
    );
    refuses(
      () =>
        f.run(
          'review_treatment_plan',
          { id, decision: 'approve', note: 'x' },
          actor,
        ),
      /there is no override/,
      409,
    );
  }
  refuses(
    () => f.run('vote_plan_override', { id, choice: 'approve' }, member),
    /Override votes have ended/,
    409,
  );
  assert.equal(f.get(id).status, 'blocked');
  assert.equal(f.get(id).override, undefined);
  assert.equal(
    memberView(f.s, reviewer.id).state.treatmentPlans.find((p) => p.id === id)
      .canReview,
    false,
  );
});

await test('NC1 the same harvest drawn in the working woods beside the corridor passes and is reviewable', () => {
  const f = coop();
  const id = f.plan([unit(outside, { intensity: 'shelterwood' })]);
  assert.equal(f.get(id).status, 'submitted');
  assert.equal(f.get(id).check.status, 'pass');
  assert.equal(
    memberView(f.s, reviewer.id).state.treatmentPlans.find((p) => p.id === id)
      .canReview,
    true,
  );
  f.run(
    'review_treatment_plan',
    { id, decision: 'approve', note: 'Outside the corridor' },
    reviewer,
  );
  assert.equal(f.get(id).status, 'reviewed');
});

await test('NC2 an override vote left open from before the rule can only be closed, and the plan does not move', () => {
  const f = coop();
  const id = f.plan([unit(across, { intensity: 'clearcut' })]);
  const electorate = f.s.members
    .filter((m) => m.status === 'active')
    .map((m) => m.id);
  // Written as stored: a record like this can only predate the rule.
  f.get(id).override = {
    id: 'legacy',
    reason: 'Old exception',
    electorate,
    quorum: 2,
    closesAt: 50,
    status: 'open',
    votes: electorate.map((memberId) => ({
      memberId,
      choice: 'approve',
      at: 10,
    })),
    createdBy: owner.id,
    createdAt: 5,
  };
  refuses(
    () => f.run('vote_plan_override', { id, choice: 'approve' }, member),
    /Override votes have ended/,
    409,
  );
  refuses(() => f.run('close_plan_override', { id }, member), /steward/i);
  f.run('close_plan_override', { id });
  assert.equal(
    f.get(id).override.status,
    'ended',
    'a unanimous old vote still adopts nothing',
  );
  assert.equal(f.get(id).override.votes.length, 3, 'the record is kept');
  assert.equal(f.get(id).status, 'blocked');
  refuses(
    () => f.run('close_plan_override', { id }),
    /No open override vote/,
    409,
  );
});

await test('NC3 a failed plan an old override returned to review cannot be approved', () => {
  const f = coop();
  const id = f.plan([unit(across, { intensity: 'clearcut' })]);
  Object.assign(f.get(id), {
    status: 'submitted',
    override: {
      id: 'legacy',
      reason: 'Old exception',
      electorate: [],
      quorum: 0,
      closesAt: 50,
      closedAt: 60,
      status: 'adopted',
      votes: [],
      createdBy: owner.id,
      createdAt: 5,
    },
  });
  assert.equal(
    memberView(f.s, reviewer.id).state.treatmentPlans.find((p) => p.id === id)
      .canReview,
    false,
  );
  refuses(
    () =>
      f.run(
        'review_treatment_plan',
        { id, decision: 'approve', note: 'x' },
        reviewer,
      ),
    /did not pass the corridor check/,
    409,
  );
  assert.equal(f.get(id).status, 'submitted');
});

await test('NC4 crown trees are never cut: single-tree selection cannot be permitted; light thinning and blowdown removal can', () => {
  assert.deepEqual([...CROWN_CUT_INTENSITIES], ['single-tree-selection']);
  // From dfm-core 0.4.0 the engine refuses a crown-tree cut inside a corridor itself, so it is
  // no longer among its light treatments. VergeCommon's own rule stays: stricter, never looser.
  for (const v of CROWN_CUT_INTENSITIES)
    assert.ok(
      !LIGHT_INTENSITIES.includes(v),
      `${v} is not an engine light treatment from 0.4.0`,
    );
  const care = corridorCareIntensities([...LIGHT_INTENSITIES]);
  assert.deepEqual(
    care,
    LIGHT_INTENSITIES.filter((v) => v !== 'single-tree-selection'),
  );
  for (const v of [
    'light-thinning',
    'invasive-removal',
    'restoration-planting',
  ])
    assert.ok(care.includes(v), v);

  const f = coop();
  const crown = unit(across, {
    intensity: 'single-tree-selection',
    corridor_permitted: true,
    reason: 'Forester recommendation',
  });
  assert.equal(noCutProblems([crown]).length, 1);
  refuses(() => f.plan([crown]), /Crown trees in the corridor are never cut/);
  refuses(
    () => previewTreatmentCheck(f.s, f.project, [crown]),
    /Crown trees in the corridor are never cut/,
  );
  assert.ok(
    featureProblems('treatments', crown, [...LIGHT_INTENSITIES]).some((m) =>
      /Crown trees in the corridor are never cut/.test(m),
    ),
    'the editor says so before submission',
  );
  // Without a permission, any cutting across the corridor is blocked by the engine.
  for (const intensity of [
    'single-tree-selection',
    'light-thinning',
    'salvage',
  ]) {
    const plain = f.plan([unit(across, { intensity })]);
    assert.equal(f.get(plain).status, 'blocked', intensity);
  }
  assert.equal(
    f.s.treatmentPlans.filter((p) => p.status !== 'blocked').length,
    0,
  );

  // Light work beneath the canopy, with a reason, keeps every link and can be reviewed.
  for (const [intensity, reason] of [
    [
      'light-thinning',
      'Thinning suppressed stems beneath the canopy; no crown trees',
    ],
    [
      'light-thinning',
      'Light removal of blowdown across the trail; crown trees stay',
    ],
    ['invasive-removal', 'Buckthorn pull'],
  ]) {
    const light = unit(across, { intensity, corridor_permitted: true, reason });
    assert.deepEqual(noCutProblems([light]), []);
    assert.deepEqual(
      featureProblems(
        'treatments',
        {
          ...light,
          properties: {
            ...light.properties,
            dfm_id: '6f0c1c0e-2a55-4d0e-9d55-0d7c8a3e2b11',
            name: 'Unit',
          },
        },
        [...LIGHT_INTENSITIES],
      ),
      [],
    );
    assert.equal(previewTreatmentCheck(f.s, f.project, [light]).status, 'pass');
    const id = f.plan([light]);
    assert.equal(f.get(id).status, 'submitted', reason);
    f.run(
      'review_treatment_plan',
      { id, decision: 'approve', note: 'Canopy kept' },
      reviewer,
    );
    assert.equal(f.get(id).status, 'reviewed');
  }
  // A light thinning still needs its reason.
  assert.ok(
    featureProblems(
      'treatments',
      unit(across, {
        intensity: 'light-thinning',
        corridor_permitted: true,
        reason: '',
      }),
      [...LIGHT_INTENSITIES],
    ).length,
  );
  // Single-tree selection outside the corridor is an ordinary working-woods harvest.
  const working = f.plan([
    unit(outside, { intensity: 'single-tree-selection' }),
  ]);
  assert.equal(f.get(working).status, 'submitted');
});

await test('NC5 the rule is stated wherever the public reads about woodland projects, without overclaiming', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  assert.match(
    NO_CUT_RULE,
    /^Inside the corridor the crown trees, .* are never cut\./,
  );
  assert.match(
    NO_CUT_RULE,
    /Light thinning beneath them and light removal of blowdown are allowed\./,
  );
  assert.match(NO_CUT_BASIS, /not a legal restriction/);
  assert.match(NO_CUT_BASIS, /conservation easement/);
  const page = await read('../app/woodland/page.tsx');
  assert.ok(page.includes('{NO_CUT_RULE}') && page.includes('{NO_CUT_BASIS}'));
  assert.ok(page.includes('id="no-cut"'));
  assert.ok(
    !/only by a recorded vote/.test(page),
    'the page no longer offers an override',
  );
  const panel = await read('../components/woodland-panel.tsx');
  assert.ok(
    panel.includes('{NO_CUT_RULE}') && panel.includes('{NO_CUT_BASIS}'),
  );
  assert.ok(
    !panel.includes("'propose_plan_override'") &&
      !panel.includes("'vote_plan_override'"),
  );
  const sentence = /crown trees are never cut/i;
  for (const file of [
    '../README.md',
    '../docs/WOODLAND.md',
    '../public/llms.txt',
    '../AGENTS.md',
  ])
    assert.match(await read(file), sentence, file);
  for (const file of ['../docs/WOODLAND.md', '../public/llms.txt'])
    assert.match(await read(file), /not a legal restriction/, file);
  // Nothing public promises permanence or legal protection the software does not give.
  for (const file of [
    '../app/woodland/page.tsx',
    '../README.md',
    '../public/llms.txt',
    '../AGENTS.md',
  ]) {
    const text = await read(file);
    assert.ok(
      !/legally protected|permanently protected|protected forever|can never be cut/i.test(
        text,
      ),
      file,
    );
  }
});
