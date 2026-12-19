// Old-growth care: what an owner agrees to do with their stretch of the corridor, who has
// confirmed it on the ground, and what makes it last. It ties the map to the land:
//
//   mapped -> joined -> care agreed -> forester confirmed -> field checked -> protected
//
// Pure and browser-safe. Records live on the woodlot (parcel) record, so they follow its
// privacy exactly: the woodlot's recorder and stewards see them, nobody else.
//
// Invariants (tests in tests/woodland-care.test.mjs):
//   OG1 The decision tree is a fixed, versioned screening aid. The same answers always give
//       the same path, and every path keeps the crown trees (NC4 in lib/woodland-no-cut.mjs).
//       It is a draft until a forester reviews it, and says so wherever it is shown.
//   OG2 Care is agreed by the woodlot's recorder or a steward, from answers to every question.
//       New answers replace the old ones and drop any forester confirmation of them.
//   OG3 A forester's confirmation is recorded by a steward who is not the woodlot's recorder,
//       with the forester's name, the visit date and a source. It is recorded as stated:
//       VergeCommon verifies no licence and no visit.
//   OG4 A field check is dated, never in the future, and says whether the crown trees stand.
//       At most CARE_LIMITS.checks are kept; the oldest go first.
//   OG5 Protection is what the owner says holds the land (easement, covenant, land trust,
//       Reserve Forestland enrollment), with its holder and source. Recorded, never verified,
//       and never described as legal protection by the software.
//   OG7 How long the protection lasts is part of the record when the owner states it: for good,
//       or a number of years from a start year. "Protected" on the ladder means protection that
//       is recorded and has not run out. A protection with no term recorded counts as before
//       and is shown as "term not recorded", never as "for good". A term that has ended is
//       shown as ended, and the step is open again. Recorded as stated, like the rest of OG5.
//   OG6 Nothing here changes a corridor check, a spine analysis, consent or any other record,
//       and a woodlot without these records behaves exactly as before.

/** Bumped whenever a question, option or rule changes, so a record names the tree it used. */
export const CARE_TREE_VERSION = 'draft-1';
export const CARE_TREE_STATUS =
  'Draft screening aid, not yet reviewed by a forester. It follows the published regional guidance on restoring old-growth characteristics and is no substitute for a forester on the ground.';
export const CARE_TREE_SOURCES = Object.freeze([
  'D’Amato & Catanzaro, Restoring Old-Growth Characteristics to New England’s and New York’s Forests (2022)',
  'Vermont Department of Forests, Parks and Recreation, Reserve Forestland: Minimum Acceptable Standards for Forest Management',
]);

/** @type {ReadonlyArray<{key: string, question: string, options: [string, string][]}>} */
export const CARE_QUESTIONS = Object.freeze([
  {
    key: 'canopy',
    question: 'What is the canopy like along this stretch?',
    options: [
      ['closed', 'Mostly closed, with tall crown trees'],
      ['gaps', 'Closed, with some gaps from storms or past cutting'],
      ['open', 'Mostly open, young or recently cut'],
    ],
  },
  {
    key: 'origin',
    question: 'How did these woods start?',
    options: [
      ['natural', 'Grew back on their own'],
      ['planted', 'Planted with a mix of native species'],
      ['plantation', 'A plantation: rows of one or two species'],
    ],
  },
  {
    key: 'invasives',
    question: 'Are invasive plants present?',
    options: [
      ['none', 'None seen'],
      ['some', 'Some, scattered'],
      ['heavy', 'Heavy: they dominate the understory'],
    ],
  },
  {
    key: 'bigwood',
    question:
      'Is there large dead wood: big standing dead trees and big logs on the ground?',
    options: [
      ['present', 'Yes, both'],
      ['scarce', 'Little or none'],
    ],
  },
  {
    key: 'blowdown',
    question: 'Is there blowdown?',
    options: [
      ['none', 'None to speak of'],
      ['light', 'Scattered trees down'],
      ['heavy', 'A whole stand is down'],
    ],
  },
  {
    key: 'access',
    question:
      'Does anything block a trail, road or right-of-way that has to stay open?',
    options: [
      ['clear', 'No'],
      ['blocked', 'Yes'],
    ],
  },
  {
    key: 'seedlings',
    question: 'Are native seedlings and saplings coming up?',
    options: [
      ['present', 'Yes'],
      ['missing', 'Few or none, or they are browsed off'],
    ],
  },
]);

export const CARE_PATHS = Object.freeze({
  leave: 'Leave it alone',
  'light-work': 'Light work beneath the canopy',
  'restore-first': 'Restore first, with a forester',
});
export const CARE_ALWAYS = Object.freeze([
  'Crown trees are never cut.',
  'Standing dead trees and fallen logs stay: they are part of old growth.',
]);
export const PROTECTION_KINDS = Object.freeze({
  easement: 'Conservation easement',
  covenant: 'Deed covenant or restriction',
  'land-trust': 'Owned by a land trust',
  'reserve-forestland': 'Reserve Forestland (Vermont Current Use)',
  other: 'Other',
});
/** How long a protection lasts, as the owner states it (OG7). */
export const PROTECTION_TERMS = Object.freeze({
  permanent: 'For good (in perpetuity)',
  years: 'For a set number of years',
  unrecorded: 'Not recorded',
});
export const MAX_TERM_YEARS = 1000;
/**
 * Where a recorded protection stands in a given year (OG7).
 * @returns {{state: 'none'|'unrecorded'|'permanent'|'running'|'ended', endsYear: number|null}}
 */
export function protectionTerm(protection, year = new Date().getUTCFullYear()) {
  if (!protection) return { state: 'none', endsYear: null };
  const t = protection.term;
  if (!t) return { state: 'unrecorded', endsYear: null };
  if (t.permanent === true) return { state: 'permanent', endsYear: null };
  const endsYear = t.startYear + t.years;
  return { state: year < endsYear ? 'running' : 'ended', endsYear };
}
export const CARE_LIMITS = Object.freeze({
  checks: 20,
  note: 1000,
  name: 160,
  source: 300,
});
/** A field check older than this many years is shown as due. */
export const CHECK_INTERVAL_YEARS = 5;

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const words = (value, max, label, required = false) => {
  if (value === undefined || value === null || value === '') {
    if (required) fail(`${label} is required.`);
    return '';
  }
  if (typeof value !== 'string') fail(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) fail(`${label} is longer than ${max} characters.`);
  if (required && !trimmed) fail(`${label} is required.`);
  return trimmed;
};
/** A real calendar day, YYYY-MM-DD, on or before the UTC day of `now`. */
function pastDay(value, label, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    fail(`${label} must be a date, YYYY-MM-DD.`);
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value)
    fail(`${label} is not a real date.`);
  if (value > new Date(now).toISOString().slice(0, 10))
    fail(`${label} cannot be in the future.`);
  if (value < '1900-01-01') fail(`${label} is too far in the past.`);
  return value;
}

/** OG2: exactly one listed answer to every question, and nothing else. */
export function cleanCareAnswers(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail('Answer every question about this stretch.');
  const answers = {};
  for (const q of CARE_QUESTIONS) {
    const value = input[q.key];
    if (!q.options.some(([option]) => option === value))
      fail(`Choose an answer for: ${q.question}`);
    answers[q.key] = value;
  }
  return answers;
}

/**
 * OG1: the path and the steps for a set of answers. Every action names the treatment
 * intensity a plan would record for it, or none when nothing is cut or planted.
 */
export function careDecision(input) {
  const a = cleanCareAnswers(input);
  const reasons = [];
  const actions = [];
  const act = (text, intensity = null) => actions.push({ text, intensity });
  let path = 'leave';
  const raise = (to) => {
    if (to === 'restore-first' || path === 'leave') path = to;
  };

  if (a.origin === 'plantation') {
    raise('restore-first');
    reasons.push('A plantation does not become old growth by standing longer.');
    act(
      'Have a forester plan the change to the place’s own species. Until then this stretch is not projected as old growth.',
    );
  }
  if (a.canopy === 'open') {
    raise('restore-first');
    reasons.push('There is no canopy yet to protect.');
    act(
      'Let it regrow, and plant native species where seedlings are missing.',
      'restoration-planting',
    );
  }
  if (a.invasives === 'heavy') {
    raise('restore-first');
    reasons.push('Heavy invasive plants stop native trees from coming up.');
    act(
      'Control invasive plants before anything else, with a forester’s plan.',
      'invasive-removal',
    );
  } else if (a.invasives === 'some') {
    raise('light-work');
    reasons.push('Scattered invasive plants are cheapest to remove now.');
    act('Pull or cut the invasive plants.', 'invasive-removal');
  }
  if (a.seedlings === 'missing' && a.canopy !== 'open') {
    raise('light-work');
    reasons.push('Without young native trees there is no next canopy.');
    act(
      'Protect seedlings from browse, or plant native species in the gaps.',
      'restoration-planting',
    );
  }
  if (a.access === 'blocked') {
    raise('light-work');
    reasons.push('A trail, road or right-of-way has to stay open.');
    act(
      'Clear only what blocks the way, and leave the wood beside it.',
      'light-thinning',
    );
  }
  if (a.blowdown === 'heavy') {
    reasons.push(
      'A stand blown down is a natural disturbance, and the fallen trees stay.',
    );
    act(
      'Record the blowdown as a corridor fact so the stand’s age is corrected. Do not salvage it.',
    );
  } else if (a.blowdown === 'light' && a.access !== 'blocked') {
    reasons.push('Scattered fallen trees are what old growth is made of.');
  }
  if (a.bigwood === 'scarce') {
    reasons.push(
      'Large dead wood is scarce, so every dead and fallen tree counts.',
    );
  }
  if (a.canopy === 'gaps' && path === 'leave') {
    reasons.push(
      'Gaps close on their own and add the uneven structure old growth has.',
    );
  }
  if (path === 'leave' && !reasons.length)
    reasons.push(
      'A closed native canopy with dead wood and young trees needs time, not work.',
    );
  if (!actions.length) act('Nothing to do but leave it to grow.');

  return {
    treeVersion: CARE_TREE_VERSION,
    answers: a,
    path,
    title: CARE_PATHS[path],
    reasons,
    actions,
    always: [...CARE_ALWAYS],
    // A forester should look before any work, and before a plantation or open ground is planned.
    foresterAdvised: path !== 'leave',
  };
}

const days = (from, to) => Math.floor((to - from) / 86_400_000);

/** The ladder for one woodlot as stored: where it stands and its next step. */
export function careLadder(parcel, { joined = false, now = Date.now() } = {}) {
  const term = protectionTerm(parcel?.protection, new Date(now).getUTCFullYear());
  const care = parcel?.care ?? null;
  const last = care?.checks?.at(-1) ?? null;
  const lastTime = last ? Date.parse(`${last.date}T00:00:00Z`) : null;
  const checkDue =
    !!care &&
    (lastTime === null || days(lastTime, now) > CHECK_INTERVAL_YEARS * 365.25);
  const steps = {
    joined: !!joined,
    agreed: !!care,
    confirmed: care?.forester?.decision === 'confirmed',
    checked: !!last && !checkDue,
    protected: !!parcel?.protection && term.state !== 'ended',
  };
  const order = ['joined', 'agreed', 'confirmed', 'checked', 'protected'];
  return {
    steps,
    next: order.find((step) => !steps[step]) ?? null,
    path: care?.path ?? null,
    treeVersion: care?.treeVersion ?? null,
    treeCurrent: !care || care.treeVersion === CARE_TREE_VERSION,
    forester: care?.forester?.decision ?? null,
    lastCheck: last?.date ?? null,
    crownTreesStanding: last ? last.crownTreesStanding : null,
    checkDue,
    protection: parcel?.protection?.kind ?? null,
    protectionTerm: term.state,
    protectionEndsYear: term.endsYear,
  };
}

export const CARE_OPS = Object.freeze([
  'record_woodlot_care',
  'confirm_woodlot_care',
  'record_woodlot_check',
  'set_woodlot_protection',
]);

/**
 * Apply one care command to a woodlot that is already found and known to be in a woodland
 * project. `h.requireSteward` is the co-op's steward rule.
 * @returns {boolean} true when the op was one of CARE_OPS
 */
export function applyCare(s, user, op, p, now, parcel, h) {
  if (!CARE_OPS.includes(op)) return false;
  if (parcel.status === 'withdrawn') fail('This woodlot was withdrawn.', 409);
  const own = parcel.createdBy === user.id;
  switch (op) {
    case 'record_woodlot_care': {
      if (!own) h.requireSteward(s, user.id);
      const decision = careDecision(p.answers);
      parcel.care = {
        answers: decision.answers,
        path: decision.path,
        treeVersion: decision.treeVersion,
        note: words(p.note, CARE_LIMITS.note, 'The note'),
        recordedBy: user.id,
        recordedAt: now,
        // OG2: a confirmation was of the old answers, so it does not carry over. Checks do.
        checks: parcel.care?.checks ?? [],
      };
      return true;
    }
    case 'confirm_woodlot_care': {
      // OG3: two people. The woodlot's recorder never records their own confirmation.
      h.requireSteward(s, user.id);
      if (own)
        fail(
          'Another steward records the forester’s confirmation for your woodlot.',
          403,
        );
      if (!parcel.care) fail('Agree the care for this woodlot first.', 409);
      if (!['confirmed', 'changes-needed'].includes(p.decision))
        fail(
          'Record whether the forester confirmed the care or asked for changes.',
        );
      parcel.care.forester = {
        name: words(p.name, CARE_LIMITS.name, 'The forester’s name', true),
        credential: words(p.credential, CARE_LIMITS.name, 'The credential'),
        visitDate: pastDay(p.visitDate, 'The visit date', now),
        decision: p.decision,
        source: words(p.source, CARE_LIMITS.source, 'The source', true),
        note: words(p.note, CARE_LIMITS.note, 'The note'),
        treeVersion: parcel.care.treeVersion,
        recordedBy: user.id,
        recordedAt: now,
      };
      return true;
    }
    case 'record_woodlot_check': {
      if (!own) h.requireSteward(s, user.id);
      if (!parcel.care) fail('Agree the care for this woodlot first.', 409);
      if (typeof p.crownTreesStanding !== 'boolean')
        fail('Say whether the crown trees are still standing.');
      const check = {
        date: pastDay(p.date, 'The check date', now),
        crownTreesStanding: p.crownTreesStanding,
        note: words(p.note, CARE_LIMITS.note, 'The note'),
        recordedBy: user.id,
        recordedAt: now,
      };
      // OG4: kept in date order, newest last, oldest dropped past the limit.
      parcel.care.checks = [...(parcel.care.checks ?? []), check]
        .sort((x, y) =>
          x.date < y.date
            ? -1
            : x.date > y.date
              ? 1
              : x.recordedAt - y.recordedAt,
        )
        .slice(-CARE_LIMITS.checks);
      return true;
    }
    case 'set_woodlot_protection': {
      if (!own) h.requireSteward(s, user.id);
      if (p.kind === null || p.kind === 'none') {
        delete parcel.protection;
        return true;
      }
      if (!Object.hasOwn(PROTECTION_KINDS, p.kind))
        fail('Choose what protects this woodlot.');
      // OG7: the term, kept only when stated.
      let term = null;
      if (p.term === 'permanent') term = { permanent: true };
      else if (p.term === 'years') {
        const year = new Date(now).getUTCFullYear();
        const years = Number(p.termYears), startYear = Number(p.startYear);
        if (!Number.isInteger(years) || years < 1 || years > MAX_TERM_YEARS)
          fail(`The term must be a whole number of years from 1 to ${MAX_TERM_YEARS}.`);
        if (!Number.isInteger(startYear) || startYear < 1800 || startYear > year)
          fail(`The start year must be a year from 1800 to ${year}.`);
        term = { years, startYear };
      } else if (p.term != null && p.term !== 'unrecorded')
        fail('Choose how long the protection lasts.');
      parcel.protection = {
        kind: p.kind,
        holder: words(p.holder, CARE_LIMITS.name, 'Who holds it', true),
        source: words(p.source, CARE_LIMITS.source, 'The source', true),
        ...(term ? { term } : {}),
        recordedBy: user.id,
        recordedAt: now,
      };
      return true;
    }
  }
  return false;
}
