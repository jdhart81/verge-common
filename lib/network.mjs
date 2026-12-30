import { cleanLink } from './valley-link.mjs';
import { cleanDesign, publicDesign } from './design-link.mjs';
import {
  joinStatus,
  publicJoinPolicy,
  setJoinPolicy,
  settleJoinPolicy,
} from './join-policy.mjs';
import { sameSketch, sketchRecord } from './land-sketch.mjs';
import {
  HELPER_LIMITS,
  HELP_STATUSES,
  helperListing,
  helpersForViewer,
  requestsForViewer,
} from './local-helpers.mjs';
import {
  SAVED_DESIGNS_PER_PARCEL,
  SAVED_DESIGNS_PER_WORKSPACE,
  sharedDesignView,
} from './field-design.mjs';
import { corridorProgressByProject } from './woodland-progress.mjs';
import { DomainError } from './domain-error.mjs';
import { allocateCents } from './allocation.mjs';
export { allocateCents } from './allocation.mjs';
import { dropValleyMarks, openTownPage, setValleyMark, setMapArea, startLivingValley } from './living-valley.mjs';
import { dropOpenParts, setOpenPart, showOpenPart } from './open-part.mjs';
import { applyWoodland, deferredCheckInput } from './woodland.mjs';
import {
  CORRIDOR_PROJECT,
  moveWoodsToCorridor,
  setOutlineShared,
  sharedLandView,
  sharedRegion,
} from './shared-land.mjs';
import { useForViewer, endUsesCrossing } from './woodland-recreation.mjs';
import {
  parcelSnapshot,
  assessmentIsCurrent,
  consentLandSnapshot,
  parcelConsentIsCurrent,
  agreementCoverageSnapshot,
  agreementIsCurrent,
  landPoolGeometry,
  pooledParcels,
  holdingBlockers,
} from './readiness.mjs';
import { validateAnalysis } from './analysis.mjs';
import { validateBoundary } from './monitoring.mjs';
import { currencies } from './international.mjs';
import { communityContentIssue } from './content-safety.mjs';
import { observationDateMetadata } from './observation-date.mjs';
import {
  applyPartnerParticipation,
  partnerParticipationView,
} from './partner-participation.mjs';
import {
  isWorkspaceSafetyCommand,
  workspaceCapacity,
  workspaceCapacityIssue,
} from './workspace-capacity.mjs';
import { allocationReconciliation } from './allocation-reconciliation.mjs';
import { planMonth, planReceipts } from './hosted-plan.mjs';
import { photoForPost, photoView } from './post-photo.mjs';
import {
  applyParticipation,
  publicResult,
  participationReport,
  participationNotices,
} from './participation.mjs';
// Shared domain rules. Every command is applied to a copy and saved atomically.

export const MEMBER_LIMIT = 500;
export const PENDING_REQUEST_LIMIT = 50;
// Per-member creation caps stop one ordinary member from filling a co-op's
// finite storage for everyone. Stewards are trusted and exempt.
export const PER_MEMBER_CREATION_LIMITS = Object.freeze({
  projects: 20,
  parcels: 50,
  updates: 300,
  tasks: 150,
});
function requireCreationAllowance(s, userId, collection) {
  if (isSteward(s, userId)) return;
  const limit = PER_MEMBER_CREATION_LIMITS[collection];
  const count = (s[collection] ?? []).filter(
    (r) => r.createdBy === userId,
  ).length;
  if (count >= limit)
    fail(
      `You have reached the limit of ${limit} ${collection} you can add to this co-op. Ask a steward for help.`,
      429,
    );
}

export { DomainError } from './domain-error.mjs';
const fail = (message, status = 400) => {
  throw new DomainError(message, status);
};
const required = (value, max = 200) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(`Enter text between 1 and ${max} characters.`);
  return value.trim();
};
const optional = (value, max = 2000) =>
  value === undefined || value === '' ? '' : required(value, max);
const integer = (v, max = 1e12) => {
  if (!Number.isSafeInteger(v) || v < 0 || v > max)
    fail(`Enter a whole number between 0 and ${max}.`);
  return v;
};
const choose = (v, options) => {
  if (!options.includes(v)) fail('Unsupported option.');
  return v;
};
const find = (items, id) =>
  items.find((x) => x.id === id) ?? fail('Record not found.', 404);
export function membership(state, userId) {
  return state.members.find(
    (m) => m.userId === userId && m.status === 'active',
  );
}
export function isSteward(state, userId) {
  return membership(state, userId)?.role === 'steward';
}
function blockedInteraction(state, first, second) {
  return (state.blocks ?? []).some(
    (b) =>
      (b.userId === first && b.blockedUserId === second) ||
      (b.userId === second && b.blockedUserId === first),
  );
}
export function requireMember(state, userId) {
  return (
    membership(state, userId) ??
    fail('Active co-op membership is required.', 403)
  );
}
export function requireSteward(state, userId) {
  if (!isSteward(state, userId))
    fail('A co-op steward must perform this action.', 403);
}
export function newWorkspace(input, user, now, id) {
  const contentIssue = communityContentIssue('create_workspace', input);
  if (contentIssue) fail(contentIssue);
  return {
    id,
    name: required(input.name, 120),
    region: required(input.region, 120),
    summary: required(input.summary, 1000),
    visibility: 'private',
    country: optional(input.country, 120),
    currency: choose(input.currency ?? 'USD', currencies),
    ownerId: user.id,
    createdAt: now,
    updatedAt: now,
    members: [
      {
        id: crypto.randomUUID(),
        userId: user.id,
        name: required(input.displayName, 80),
        role: 'steward',
        status: 'active',
        joinedAt: now,
      },
    ],
    organization: null,
    partnerships: [],
    invitations: [],
    assessments: [],
    authority: null,
    parcels: [],
    satelliteSearches: [],
    observations: [],
    analysisJobs: [],
    analysisResults: [],
    projects: [],
    updates: [],
    events: [],
    comments: [],
    reports: [],
    blocks: [],
    tasks: [],
    agreements: [],
    evidence: [],
    proposals: [],
    charters: [],
    lots: [],
    settlements: [],
    allocations: [],
    retirements: [],
    audit: [],
  };
}
function approvedEvidence(s, id, projectId) {
  const e = find(s.evidence, id);
  if (projectId && e.projectId !== projectId)
    fail('The evidence must belong to this project.');
  if (e.status !== 'reviewed') fail('Select independently reviewed evidence.');
  return e;
}
function settlementProject(s, settlementId) {
  const settlement = find(s.settlements, settlementId);
  const lot = find(s.lots, settlement.lotId);
  return find(s.projects, lot.projectId).id;
}
function paymentReference(s, value) {
  const reference = required(value, 300);
  if (
    s.allocations.some((allocation) =>
      [
        ...(allocation.payments ?? []),
        ...(allocation.disbursements ?? []),
      ].some((receipt) => receipt.reference === reference),
    )
  )
    fail('This payment reference is already recorded.');
  return reference;
}
/**
 * LC1: must the landowner answer a consent this user records? Yes when someone else records it
 * and the member who recorded the land is still an active member. Land a steward recorded for an
 * owner who is not in the co-op, or whose member has left, is answered on paper as before.
 */
function landownerMustAnswer(s, parcel, userId) {
  if (parcel.createdBy === userId) return false;
  return s.members.some((m) => m.userId === parcel.createdBy && m.status === 'active');
}
function review(record, userId, decision, now, authorId = record.createdBy) {
  if (record.status !== 'submitted')
    fail('This record has already been reviewed.');
  if (authorId === userId)
    fail('Another steward must review this record.', 403);
  record.status = decision === 'approve' ? 'reviewed' : 'rejected';
  record.reviewedBy = userId;
  record.reviewedAt = now;
}
// Close an allocation proposal and, if it passed, adopt its charter. Adoption needs
// two-thirds participation and approval by more than half of the frozen electorate.
function tallyProposal(s, proposal, now) {
  const passed =
    proposal.votes.length >= proposal.quorum &&
    proposal.votes.filter((v) => v.choice === 'approve').length >
      proposal.electorate.length / 2;
  proposal.status = passed ? 'adopted' : 'not_adopted';
  proposal.closedAt = now;
  if (passed)
    s.charters.push({
      id: proposal.id,
      version: s.charters.length + 1,
      shares: proposal.shares,
      stewardshipBps: proposal.stewardshipBps,
      treasuryBps: proposal.treasuryBps,
      adoptedAt: now,
    });
}
function safeLink(value) {
  if (!value) return '';
  let u;
  try {
    u = new URL(value);
  } catch {
    fail('Enter a complete HTTPS reference.');
  }
  if (u.protocol !== 'https:' || u.username || u.password)
    fail('Use an HTTPS reference without credentials.');
  return u.href;
}
/**
 * @param {object} [context] server-side inputs that never come from the request body:
 *   woodlandCheck, a corridor check result the server computed off-thread for this command
 *   (used only when its input checksum matches; lib/woodland.mjs WS7).
 */
export function applyCommand(
  previous,
  user,
  input,
  now = Date.now(),
  id = crypto.randomUUID(),
  context = {},
) {
  const s = structuredClone(previous),
    op = required(input.op, 50),
    p = input.payload ?? {};
  if (
    s.visibility === 'archived' &&
    !isWorkspaceSafetyCommand(previous, user, input)
  )
    fail(
      'This co-op is archived. Safety changes and private operator reports remain available.',
    );
  const contentIssue = communityContentIssue(op, p);
  if (contentIssue) fail(contentIssue);
  if (
    s.financialRecordsRedactedAt &&
    [
      'record_lot',
      'review_lot',
      'record_settlement',
      'review_settlement',
      'create_allocation',
      'approve_allocation',
      'record_payment',
      'review_payment',
      'record_disbursement',
      'review_disbursement',
      'record_retirement',
      'review_retirement',
    ].includes(op)
  )
    fail(
      'Financial recording is paused because account deletion removed supporting references. Existing anonymous totals remain available; contact support before recording further activity.',
      409,
    );
  let openJoin = false;
  if (op === 'request_membership' || op === 'accept_invitation') {
    if (op === 'accept_invitation') {
      const invitation = (s.invitations ?? []).find(
        (i) => i.tokenHash === p.tokenHash,
      );
      if (
        !invitation ||
        invitation.revoked ||
        invitation.expiresAt <= now ||
        invitation.usedBy
      )
        fail('This invitation is unavailable or expired.', 403);
      invitation.usedBy = user.id;
      invitation.usedAt = now;
    }
    if (op === 'request_membership' && s.visibility !== 'public')
      fail('This co-op is not accepting public membership requests.', 403);
    if (s.members.some((m) => m.userId === user.id))
      fail('You already have a membership or request.');
    // Only active members count toward the cap, so rejected or abandoned
    // requests cannot exhaust it; pending requests have their own small cap.
    if (s.members.filter((m) => m.status === 'active').length >= MEMBER_LIMIT)
      fail('This pilot co-op has reached its member limit.');
    if (
      s.members.filter((m) => m.status === 'pending').length >=
      PENDING_REQUEST_LIMIT
    )
      fail(
        'This co-op has too many open membership requests. Try again after stewards review them.',
        429,
      );
    // OJ3-OJ5 (lib/join-policy.mjs): an open co-op takes the person in at once, unless growth is
    // paused or today's open joins are used up; every guard above has already run.
    const status = joinStatus(s, {
      now,
      growthPaused: workspaceCapacity(previous).growthPaused,
    });
    openJoin = status === 'active';
    s.members.push({
      id,
      userId: user.id,
      name: required(p.name, 80),
      role: 'member',
      status,
      joinedAt: now,
      ...(openJoin ? { approvedAt: now } : {}),
      referralId:
        /^[0-9a-f-]{36}$/.test(p.referral ?? '') &&
        s.members.some(
          (m) =>
            m.id === p.referral &&
            m.status === 'active' &&
            m.userId !== user.id,
        )
          ? p.referral
          : '',
      activity:
        typeof p.activity === 'string' &&
        new RegExp(
          `^/activity/${s.id}/(project|event|update)/[0-9a-f-]{36}/$`,
        ).test(p.activity)
          ? p.activity
          : '',
    });
  } else {
    const member = requireMember(s, user.id);
    if (
      !applyParticipation(s, user, op, p, now, id, {
        fail,
        find,
        requireSteward,
        membership,
      })
    )
      switch (op) {
        case 'create_invitation': {
          requireSteward(s, user.id);
          s.invitations ??= [];
          if (s.invitations.length >= 200) fail('Invitation limit reached.');
          if (!/^[a-f0-9]{64}$/.test(p.tokenHash ?? ''))
            fail('Invalid invitation.');
          s.invitations.push({
            id,
            label: required(p.label, 120),
            tokenHash: p.tokenHash,
            // IM1 (lib/invitation-map.mjs): the steward's choice to show the corridor map
            map: p.map === true,
            expiresAt: now + 7 * 86400000,
            createdAt: now,
            revoked: false,
          });
          break;
        }
        case 'revoke_invitation':
          requireSteward(s, user.id);
          find(s.invitations ?? [], p.id).revoked = true;
          break;
        case 'update_organization':
          requireSteward(s, user.id);
          s.organization = {
            name: required(p.name, 160),
            kind: choose(p.kind, [
              'nonprofit',
              'land_trust',
              'community_group',
            ]),
            // A neighborhood group may have no website. Stored as '' when absent.
            website: String(p.website ?? '').trim()
              ? safeLink(required(p.website, 500))
              : '',
            region: required(p.region, 120),
            services: required(p.services, 1000),
            visibility: choose(p.visibility, ['members', 'public']),
            relationship: 'self_reported',
            updatedAt: now,
          };
          break;
        case 'record_partnership': {
          requireSteward(s, user.id);
          find(s.projects, p.projectId);
          approvedEvidence(s, p.evidenceId, p.projectId);
          s.partnerships ??= [];
          if (s.partnerships.length >= 100)
            fail('Partner record limit reached.');
          s.partnerships.push({
            id,
            projectId: p.projectId,
            name: required(p.name, 160),
            website: safeLink(required(p.website, 500)),
            role: required(p.role, 1000),
            agreementReference: required(p.agreementReference, 500),
            evidenceId: p.evidenceId,
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
          });
          break;
        }
        case 'save_woodland_layers':
        case 'review_woodland_layers':
        case 'submit_treatment_plan':
        case 'review_treatment_plan':
        case 'propose_plan_override':
        case 'vote_plan_override':
        case 'close_plan_override':
        case 'plan_parcel_join':
        case 'save_context_parcels':
        case 'set_node_change':
        case 'save_plan_lines':
        case 'remove_plan_lines':
        case 'save_forest_layers':
        case 'remove_forest_layers':
        case 'set_kept_ground':
        case 'record_reserve_reading':
        case 'remove_context_parcels':
        case 'propose_corridor_use':
        case 'agree_corridor_use':
        case 'open_corridor_use_vote':
        case 'vote_corridor_use':
        case 'close_corridor_use_vote':
        case 'end_corridor_use':
        case 'record_corridor_fact':
        case 'review_corridor_fact':
        case 'propose_edge_band':
        case 'record_woodlot_care':
        case 'confirm_woodlot_care':
        case 'record_woodlot_check':
        case 'set_woodlot_protection': {
          try {
            applyWoodland(s, user, op, p, now, id, {
              requireSteward,
              review,
              member,
              precomputedCheck: context?.woodlandCheck ?? null,
            });
          } catch (error) {
            // A deferred check (lib/woodland.mjs WS7) carries its input to the server.
            if (error instanceof DomainError || deferredCheckInput(error))
              throw error;
            fail(error.message, error.status ?? 400);
          }
          break;
        }
        case 'invite_partner_representative':
        case 'respond_partner_invitation':
        case 'review_partner_representative':
        case 'end_partner_participation': {
          try {
            applyPartnerParticipation(s, user.id, op, p, now, id);
          } catch (error) {
            fail(error.message, error.status ?? 400);
          }
          break;
        }
        case 'review_partnership': {
          requireSteward(s, user.id);
          const partner = find(s.partnerships ?? [], p.id);
          approvedEvidence(s, partner.evidenceId, partner.projectId);
          review(
            partner,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'revoke_partnership': {
          requireSteward(s, user.id);
          const partner = find(s.partnerships ?? [], p.id);
          if (partner.status !== 'reviewed')
            fail('Only reviewed partner records can be revoked.');
          partner.revocationReason = required(p.reason, 1000);
          partner.status = 'revoked';
          partner.revokedBy = user.id;
          partner.revokedAt = now;
          break;
        }
        case 'record_assessment': {
          requireSteward(s, user.id);
          find(s.projects, p.projectId);
          const parcels = s.parcels.filter(
            (x) => x.projectId === p.projectId && x.status === 'reviewed',
          );
          if (!parcels.length)
            fail('Have another steward review at least one parcel first.');
          if (parcels.length !== pooledParcels(s, p.projectId).length)
            fail(
              'Review or withdraw every included parcel before assessing the pool.',
            );
          const geometry = landPoolGeometry(s, p.projectId);
          if (!geometry.complete)
            fail(
              'Review all boundaries, reconcile recorded areas, and resolve parcel overlaps before assessing the pool.',
            );
          s.assessments ??= [];
          s.assessments.push({
            id,
            projectId: p.projectId,
            program: required(p.program, 200),
            methodology: required(p.methodology, 200),
            source: safeLink(required(p.source, 500)),
            minimumSquareMetres: integer(p.minimumSquareMetres),
            parcelIds: parcels.map((x) => x.id),
            parcelSnapshot: parcelSnapshot(s, p.projectId),
            areaSquareMetres: geometry.areaSquareMetres,
            areaMethod: geometry.areaMethod,
            criteria: required(p.criteria, 4000),
            gaps: required(p.gaps, 4000),
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_assessment': {
          requireSteward(s, user.id);
          const assessment = find(s.assessments ?? [], p.id);
          if (p.decision === 'approve' && !assessmentIsCurrent(s, assessment))
            fail(
              'Land records changed or this legacy assessment lacks a snapshot. Record a new assessment before approval.',
            );
          review(
            assessment,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'update_regional_settings':
          requireSteward(s, user.id);
          if (s.settlements.length && p.currency !== (s.currency ?? 'USD'))
            fail(
              'Currency is locked after the first settlement to preserve existing amounts.',
            );
          s.currency = choose(p.currency, currencies);
          s.country = required(p.country, 120);
          break;
        case 'set_link': {
          // VL1: a steward names the short link to the public page; '' clears it.
          requireSteward(s, user.id);
          const { link, error } = cleanLink(p.link);
          if (error) fail(error);
          if (link && s.operatorRestriction)
            fail('The operator has restricted public listing while a safety concern is reviewed. Contact support.', 403);
          if (link) s.link = link;
          else delete s.link;
          break;
        }
        case 'set_design': {
          // DL1, DL2: a steward names the co-op's design on the DFM site; '' clears it.
          requireSteward(s, user.id);
          const { design, error } = cleanDesign(p.design);
          if (error) fail(error);
          if (design) s.design = design;
          else delete s.design;
          break;
        }
        case 'set_join_policy':
          // OJ2, OJ9: any steward chooses who can join
          requireSteward(s, user.id);
          setJoinPolicy(s, p.policy, fail);
          break;
        case 'update_coop':
          requireSteward(s, user.id);
          if (s.operatorRestriction && p.visibility === 'public')
            fail(
              'The operator has restricted public listing while a safety concern is reviewed. Contact support.',
              403,
            );
          s.name = required(p.name, 120);
          s.region = required(p.region, 120);
          s.summary = required(p.summary, 1000);
          s.visibility = choose(p.visibility, ['private', 'public']);
          break;
        case 'member_status': {
          requireSteward(s, user.id);
          const m = find(s.members, p.id);
          if (m.userId === s.ownerId)
            fail('The founding steward cannot be removed.');
          const status = choose(p.status, ['active', 'rejected', 'removed']);
          if (m.role === 'steward' && user.id !== s.ownerId)
            fail('Only the founding steward can remove another steward.', 403);
          m.status = status;
          if (status === 'active') m.approvedAt = now;
          break;
        }
        case 'member_role': {
          if (user.id !== s.ownerId)
            fail('Only the founding steward manages steward roles.', 403);
          const m = find(s.members, p.id);
          if (m.userId === s.ownerId)
            fail('The founding steward must remain a steward.');
          if (m.status !== 'active') fail('Activate this membership first.');
          m.role = choose(p.role, ['member', 'steward']);
          break;
        }
        case 'transfer_stewardship': {
          if (user.id !== s.ownerId)
            fail(
              'Only the founding steward can transfer this responsibility.',
              403,
            );
          const nextOwner = find(s.members, p.id);
          if (
            nextOwner.userId === user.id ||
            nextOwner.status !== 'active' ||
            nextOwner.role !== 'steward'
          )
            fail(
              'Choose another active steward who has agreed to take responsibility.',
            );
          if (p.confirmation !== 'TRANSFER')
            fail('Confirm the stewardship transfer.');
          s.ownerId = nextOwner.userId;
          break;
        }
        case 'block_member': {
          const target = find(s.members, p.id);
          if (target.userId === user.id) fail('You cannot block yourself.');
          s.blocks ??= [];
          if (
            !s.blocks.some(
              (b) => b.userId === user.id && b.blockedUserId === target.userId,
            )
          )
            s.blocks.push({
              userId: user.id,
              blockedUserId: target.userId,
              at: now,
            });
          break;
        }
        case 'unblock_member': {
          const target = find(s.members, p.id);
          s.blocks = (s.blocks ?? []).filter(
            (b) => b.userId !== user.id || b.blockedUserId !== target.userId,
          );
          break;
        }
        case 'leave':
          if (user.id === s.ownerId)
            fail(
              'The founding steward must archive the co-op rather than leave.',
            );
          member.status = 'removed';
          break;
        case 'archive':
          if (user.id !== s.ownerId)
            fail('Only the founding steward can archive.', 403);
          s.visibility = 'archived';
          break;
        case 'create_project':
          requireCreationAllowance(s, user.id, 'projects');
          s.projects.push({
            id,
            name: required(p.name, 120),
            summary: required(p.summary, 2000),
            region: required(p.region, 120),
            kind: choose(p.kind, [
              'ecohedge',
              'landscape',
              'restoration',
              'grassland',
              'woodland',
            ]),
            status: 'proposed',
            visibility: 'members',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        case 'project_status': {
          requireSteward(s, user.id);
          const project = find(s.projects, p.id);
          project.status = choose(p.status, [
            'proposed',
            'active',
            'completed',
            'cancelled',
          ]);
          project.visibility = choose(p.visibility, ['members', 'public']);
          break;
        }
        case 'save_boundary': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          if (parcel.status === 'withdrawn')
            fail('This parcel was withdrawn from the pool.');
          let boundary;
          try {
            boundary = validateBoundary(p.geometry);
          } catch (e) {
            fail(e.message);
          }
          parcel.boundaries ??= [];
          if (parcel.boundaries.length >= 20)
            fail('Boundary version limit reached.');
          parcel.boundaries.push({
            id,
            ...boundary,
            consentReference: required(p.consentReference, 300),
            externalSearchAllowed: p.externalSearchAllowed === true,
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
          });
          break;
        }
        case 'review_boundary': {
          requireSteward(s, user.id);
          const parcel = find(s.parcels, p.parcelId);
          review(
            find(parcel.boundaries ?? [], p.id),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'revoke_satellite_consent': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          const boundary = find(parcel.boundaries ?? [], p.id);
          boundary.externalSearchAllowed = false;
          boundary.consentRevokedAt = now;
          break;
        }
        case 'suggest_helper': {
          // LH1, LH2: a public listing any member may suggest; shown after a steward's review.
          let listing;
          try {
            listing = helperListing(p);
          } catch (e) {
            fail(e.message);
          }
          s.helpers ??= [];
          if (s.helpers.length >= HELPER_LIMITS.helpers)
            fail('Local helper limit reached.', 409);
          if (!isSteward(s, user.id) && s.helpers.filter((x) => x.createdBy === user.id).length >= HELPER_LIMITS.suggestionsPerMember)
            fail('You have reached the limit of helpers you can suggest. Ask a steward for help.', 429);
          if (s.helpers.some((x) => x.status !== 'rejected' && x.sourceUrl === listing.sourceUrl && x.kind === listing.kind))
            fail('This helper is already listed.', 409);
          s.helpers.push({ id, ...listing, createdBy: user.id, createdAt: now, status: 'submitted' });
          break;
        }
        case 'review_helper': {
          requireSteward(s, user.id);
          review(find(s.helpers ?? [], p.id), user.id, choose(p.decision, ['approve', 'reject']), now);
          break;
        }
        case 'remove_helper': {
          requireSteward(s, user.id);
          const helper = find(s.helpers ?? [], p.id);
          s.helpers = s.helpers.filter((x) => x.id !== helper.id);
          break;
        }
        case 'ask_helper': {
          // LH4, LH5: the landowner's own note that they asked; nothing is sent anywhere.
          const helper = find(s.helpers ?? [], p.helperId);
          if (helper.status !== 'reviewed') fail('This helper is not listed yet.');
          let parcelId = null;
          if (p.parcelId) {
            const parcel = find(s.parcels, p.parcelId);
            if (parcel.createdBy !== user.id)
              fail('Only the member who recorded this land can ask a helper about it.', 403);
            parcelId = parcel.id;
          }
          s.helpRequests ??= [];
          if (s.helpRequests.length >= HELPER_LIMITS.requests)
            fail('Help request limit reached.', 409);
          if (s.helpRequests.filter((x) => x.createdBy === user.id).length >= HELPER_LIMITS.requestsPerMember)
            fail('You have reached the limit of open help requests. Close one first.', 429);
          s.helpRequests.push({
            id,
            helperId: helper.id,
            parcelId,
            about: optional(p.about, 500),
            status: 'asked',
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          });
          break;
        }
        case 'update_help_request': {
          const request = find(s.helpRequests ?? [], p.id);
          if (request.createdBy !== user.id)
            fail('Only the member who asked can update this.', 403);
          request.status = choose(p.status, HELP_STATUSES);
          request.updatedAt = now;
          break;
        }
        case 'remove_help_request': {
          const request = find(s.helpRequests ?? [], p.id);
          if (request.createdBy !== user.id)
            fail('Only the member who asked can remove this.', 403);
          s.helpRequests = s.helpRequests.filter((x) => x.id !== request.id);
          break;
        }
        case 'save_field_design': {
          // The design itself comes only from context.fieldDesign, which the server builds from
          // a receipt it checked (FD9). A request body cannot supply or alter it.
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          if (parcel.status === 'withdrawn')
            fail('This parcel was withdrawn from the pool.');
          const design = context?.fieldDesign;
          if (!design || design.layoutId !== p.layoutId || design.jobId !== p.jobId)
            fail('A field design is saved from a finished plan.', 400);
          s.fieldDesigns ??= [];
          if (s.fieldDesigns.some((x) => x.parcelId === parcel.id && x.jobId === design.jobId && x.layoutId === design.layoutId))
            fail('This layout is already saved for this parcel.', 409);
          if (s.fieldDesigns.filter((x) => x.parcelId === parcel.id).length >= SAVED_DESIGNS_PER_PARCEL)
            fail(`A parcel keeps ${SAVED_DESIGNS_PER_PARCEL} designs. Remove one first.`, 409);
          if (s.fieldDesigns.length >= SAVED_DESIGNS_PER_WORKSPACE)
            fail('Field design limit reached.', 409);
          s.fieldDesigns.push({
            id,
            parcelId: parcel.id,
            boundaryId: parcel.boundaries?.at(-1)?.id ?? null,
            ...design,
            shared: false,
            // FD11: it is the landowner's land. A design a steward saves is a proposal until
            // the member who recorded the parcel accepts it.
            accepted: parcel.createdBy === user.id,
            acceptedAt: parcel.createdBy === user.id ? now : null,
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'save_land_sketch': {
          // SK1: it is the landowner's land, and a sketch is their own drawing of it.
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id)
            fail('Only the member who recorded this land can keep a sketch for it.', 403);
          if (parcel.status === 'withdrawn')
            fail('This parcel was withdrawn from the pool.');
          let record;
          try {
            record = sketchRecord(p, new Date(now).toISOString().slice(0, 10));   // SK2, SK3
          } catch (e) {
            fail(e.message);
          }
          s.fieldDesigns ??= [];
          if (s.fieldDesigns.some((x) => x.parcelId === parcel.id && sameSketch(x, record)))
            fail('This sketch is already kept for this land.', 409);
          if (s.fieldDesigns.filter((x) => x.parcelId === parcel.id).length >= SAVED_DESIGNS_PER_PARCEL)
            fail(`A parcel keeps ${SAVED_DESIGNS_PER_PARCEL} designs. Remove one first.`, 409);
          if (s.fieldDesigns.length >= SAVED_DESIGNS_PER_WORKSPACE)
            fail('Field design limit reached.', 409);
          s.fieldDesigns.push({
            id,
            parcelId: parcel.id,
            boundaryId: parcel.boundaries?.at(-1)?.id ?? null,
            ...record,
            shared: false,
            accepted: true,
            acceptedAt: now,
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'accept_field_design':
        case 'share_field_design': {
          const design = find(s.fieldDesigns ?? [], p.id);
          const parcel = find(s.parcels, design.parcelId);
          if (parcel.createdBy !== user.id)
            fail('Only the member who recorded this land can accept or share a design for it.', 403);
          if (op === 'accept_field_design') {
            if (design.accepted) fail('This design is already accepted.');
            design.accepted = true;
            design.acceptedAt = now;
          } else {
            if (!design.accepted) fail('Accept the design before sharing it.');
            design.shared = p.shared === true;
          }
          break;
        }
        case 'remove_field_design': {
          const design = find(s.fieldDesigns ?? [], p.id);
          const parcel = find(s.parcels, design.parcelId);
          if (parcel.createdBy !== user.id) {
            requireSteward(s, user.id);
            // FD12: a steward withdraws their own proposal or takes down a shared plan, but
            // never touches a plan the landowner has kept to themselves.
            if (design.createdBy !== user.id && !(design.shared && design.accepted))
              fail('This plan belongs to the landowner until they share it.', 403);
          }
          s.fieldDesigns = s.fieldDesigns.filter((x) => x.id !== design.id);
          break;
        }
        case 'record_satellite_search': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          const boundary = parcel.boundaries?.at(-1);
          if (
            !boundary ||
            boundary.id !== p.boundaryId ||
            boundary.status !== 'reviewed' ||
            !boundary.externalSearchAllowed
          )
            fail(
              'The current boundary must be reviewed and allow external searches.',
            );
          s.satelliteSearches ??= [];
          if (s.satelliteSearches.length >= 200)
            fail('Monitoring search limit reached.');
          s.satelliteSearches.push({
            id,
            ...p,
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'create_analysis_job': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          const boundary = parcel.boundaries?.at(-1);
          if (!boundary || boundary.status !== 'reviewed')
            fail('Review the current boundary first.');
          const available = (s.satelliteSearches ?? [])
            .filter(
              (r) => r.parcelId === parcel.id && r.boundaryId === boundary.id,
            )
            .flatMap((r) => r.scenes);
          const before = find(available, p.beforeId),
            after = find(available, p.afterId);
          if (Date.parse(before.acquiredAt) >= Date.parse(after.acquiredAt))
            fail('Choose two different scenes in chronological order.');
          s.analysisJobs ??= [];
          if (s.analysisJobs.length >= 200) fail('Analysis job limit reached.');
          s.analysisJobs.push({
            id,
            parcelId: parcel.id,
            boundaryId: boundary.id,
            geometry: boundary.geometry,
            geometryCanonical: JSON.stringify(boundary.geometry),
            scenes: [before, after],
            algorithm: 'paired-ndvi-v1',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'import_analysis': {
          const job = find(s.analysisJobs ?? [], p.jobId),
            parcel = find(s.parcels, job.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          s.analysisResults ??= [];
          if (s.analysisResults.some((r) => r.jobId === job.id))
            fail(
              'This job already has a receipt; create a new job for a rerun.',
            );
          let receipt;
          try {
            receipt = validateAnalysis(p.receipt, job);
          } catch (e) {
            fail(e.message);
          }
          s.analysisResults.push({
            id,
            parcelId: parcel.id,
            jobId: job.id,
            receipt,
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_analysis': {
          requireSteward(s, user.id);
          const result = find(s.analysisResults ?? [], p.id);
          review(
            result,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          result.reviewNote = required(p.note, 2000);
          break;
        }
        case 'record_observation': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          const boundary = parcel.boundaries?.at(-1);
          if (!boundary || boundary.status !== 'reviewed')
            fail('Review the current boundary first.');
          const observedAt = integer(p.observedAt, 8640000000000000);
          if (observedAt > now)
            fail('Observation dates cannot be in the future.');
          let dateMetadata;
          try {
            dateMetadata = observationDateMetadata(p);
          } catch (error) {
            fail(error.message);
          }
          s.observations ??= [];
          if (s.observations.length >= 1000) fail('Observation limit reached.');
          s.observations.push({
            id,
            parcelId: parcel.id,
            boundaryId: boundary.id,
            observedAt,
            ...dateMetadata,
            method: required(p.method, 1000),
            finding: required(p.finding, 2000),
            reference: safeLink(p.reference),
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_observation':
          requireSteward(s, user.id);
          review(
            find(s.observations ?? [], p.id),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        case 'record_parcel': {
          requireCreationAllowance(s, user.id, 'parcels');
          find(s.projects, p.projectId);
          s.parcels.push({
            id,
            projectId: p.projectId,
            name: required(p.name, 120),
            landReference: required(p.landReference, 300),
            areaSquareMetres: integer(p.areaSquareMetres, 1e12),
            consentReference: required(p.consentReference, 300),
            notes: optional(p.notes, 2000),
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
          });
          break;
        }
        // SL1 to SL4 (lib/shared-land.mjs): a member's own woods join the shared corridor project.
        case 'add_woods_to_corridor':
          moveWoodsToCorridor(s, user.id, p.parcelId, {
            fail,
            newProject: () => {
              requireCreationAllowance(s, user.id, 'projects');
              const project = {
                id,
                ...CORRIDOR_PROJECT,
                region: sharedRegion(s.region),
                kind: 'woodland',
                status: 'proposed',
                visibility: 'members',
                createdBy: user.id,
                createdAt: now,
              };
              s.projects.push(project);
              return project;
            },
          });
          break;
        // SL5: the owner's own choice, for one piece of land.
        // OP1 to OP3 (lib/open-part.mjs): the part of the valley plan an owner is open to adding.
        case 'set_open_part':
          setOpenPart(s, user.id, p.parcelId, p.takeBack === true, context?.openPart ?? null, { fail, id, now });
          break;
        // OP7: a yes of its own to showing it on the model and in the plan for the town.
        case 'show_open_part':
          showOpenPart(s, user.id, p.parcelId, p.show, { fail, now });
          break;
        // LV1 to LV5 (lib/living-valley.mjs)
        case 'start_living_valley':
          requireSteward(s, user.id);
          startLivingValley(s, p, { fail, now });
          break;
        // AN3: where a public co-op's map opens when its town is in no list
        case 'set_map_area':
          requireSteward(s, user.id);
          setMapArea(s, p.place, { fail });
          break;
        case 'set_valley_mark':
          setValleyMark(s, user.id, p, { fail, id, now });
          break;
        case 'open_town_page':
          requireSteward(s, user.id);
          openTownPage(s, p.open, { fail, now });
          break;
        case 'share_land_outline':
          setOutlineShared(s, user.id, p.parcelId, p.shared, { fail });
          break;
        case 'review_parcel': {
          requireSteward(s, user.id);
          const parcel = find(s.parcels, p.id);
          review(
            parcel,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
            parcel.areaUpdatedBy ?? parcel.createdBy,
          );
          break;
        }
        case 'use_boundary_area': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          if (parcel.status === 'withdrawn')
            fail('This parcel was withdrawn from the pool.');
          const boundary = parcel.boundaries?.at(-1);
          if (boundary?.status !== 'reviewed')
            fail('Review the current boundary first.');
          let measured;
          try {
            measured = validateBoundary(boundary.geometry).areaSquareMetres;
          } catch {
            fail('The current boundary is invalid.');
          }
          const area = Math.round(measured);
          if (area < 1)
            fail('The boundary is too small to record in whole square metres.');
          if (parcel.areaSquareMetres === area)
            fail(
              'The recorded area already matches the rounded boundary area.',
            );
          parcel.areaRevisions ??= [];
          parcel.areaRevisions.push({
            areaSquareMetres: parcel.areaSquareMetres,
            replacedBy: user.id,
            replacedAt: now,
          });
          parcel.areaSquareMetres = area;
          parcel.status = 'submitted';
          parcel.areaUpdatedBy = user.id;
          delete parcel.reviewedBy;
          delete parcel.reviewedAt;
          break;
        }
        case 'record_parcel_consent': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          if (
            parcel.status !== 'reviewed' ||
            parcel.boundaries?.at(-1)?.status !== 'reviewed'
          )
            fail(
              'Review this parcel and its current boundary before recording pooling consent.',
            );
          if (p.attested !== true)
            fail(
              'Confirm that the referenced holder consent covers pooling this parcel and the current boundary.',
            );
          parcel.consents ??= [];
          if (parcel.consents.length >= 50)
            fail('Consent version limit reached.');
          parcel.consents.push({
            id,
            holder: required(p.holder, 200),
            authority: required(p.authority, 1000),
            reference: required(p.reference, 300),
            scope: required(p.scope, 2000),
            landSnapshot: consentLandSnapshot(parcel),
            attested: true,
            createdBy: user.id,
            createdAt: now,
            // LC1 (tests/landowner-consent.test.mjs): a consent a steward records for land that
            // an active member recorded is a proposal until that member accepts it. It is
            // their land.
            status: landownerMustAnswer(s, parcel, user.id) ? 'proposed' : 'submitted',
          });
          break;
        }
        case 'accept_parcel_consent':
        case 'decline_parcel_consent': {
          // LC2: only the member who recorded the land answers a proposal made for it.
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id)
            fail('Only the member who recorded this land can answer a consent proposed for it.', 403);
          const consent = find(parcel.consents ?? [], p.id);
          if (consent.status !== 'proposed')
            fail('This consent is not waiting for the landowner.');
          if (op === 'accept_parcel_consent') {
            if (
              consent !== parcel.consents.at(-1) ||
              JSON.stringify(consent.landSnapshot) !== JSON.stringify(consentLandSnapshot(parcel))
            )
              fail('Land records changed. Ask for a new consent proposal for the current parcel and boundary.');
            if (p.attested !== true)
              fail('Confirm that you agree to this for your own land.');
            consent.status = 'submitted';
            consent.acceptedBy = user.id;
            consent.acceptedAt = now;
          } else {
            consent.status = 'declined';
            consent.declinedBy = user.id;
            consent.declinedAt = now;
          }
          break;
        }
        case 'review_parcel_consent': {
          requireSteward(s, user.id);
          const parcel = find(s.parcels, p.parcelId);
          const consent = find(parcel.consents ?? [], p.id);
          // LC3: nobody reviews a consent the landowner has not accepted.
          if (consent.status === 'proposed')
            fail('The landowner has not accepted this consent yet.');
          if (
            p.decision === 'approve' &&
            (consent !== parcel.consents.at(-1) ||
              parcel.status !== 'reviewed' ||
              parcel.boundaries?.at(-1)?.status !== 'reviewed' ||
              JSON.stringify(consent.landSnapshot) !==
                JSON.stringify(consentLandSnapshot(parcel)))
          )
            fail(
              'Land records changed. Record new pooling consent for the current parcel and boundary.',
            );
          consent.reviewNote = required(p.note, 2000);
          review(
            consent,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'revoke_parcel_consent': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          const consent = find(parcel.consents ?? [], p.id);
          if (!['proposed', 'submitted', 'reviewed'].includes(consent.status))
            fail('This consent is no longer active.');
          consent.status = 'revoked';
          consent.revocationReason = required(p.reason, 1000);
          consent.revokedAt = now;
          consent.revokedBy = user.id;
          break;
        }
        case 'withdraw_parcel': {
          const parcel = find(s.parcels, p.parcelId);
          if (parcel.createdBy !== user.id) requireSteward(s, user.id);
          if (parcel.status === 'withdrawn')
            fail('This parcel was already withdrawn.');
          parcel.withdrawalReason = required(p.reason, 1000);
          parcel.status = 'withdrawn';
          parcel.withdrawnAt = now;
          parcel.withdrawnBy = user.id;
          // RC7 (lib/woodland-recreation.mjs): recreation uses crossing it end with it.
          endUsesCrossing(s, [parcel.id], now);
          // KG5 (lib/kept-ground.mjs): ground marked as kept on it goes with it.
          if (Array.isArray(s.keptGround)) {
            s.keptGround = s.keptGround.filter((k) => k.parcelId !== parcel.id);
            if (!s.keptGround.length) delete s.keptGround;
          }
          dropOpenParts(s, (landId) => landId === parcel.id);                       // OP5
          dropValleyMarks(s, (landId) => landId === parcel.id);                     // LV4
          break;
        }
        case 'record_authority': {
          requireSteward(s, user.id);
          if (s.authority?.status === 'reviewed')
            fail('Reviewed authority is frozen in this release.');
          approvedEvidence(s, p.evidenceId);
          s.authority = {
            id,
            legalName: required(p.legalName, 200),
            jurisdiction: required(p.jurisdiction, 160),
            reference: required(p.reference, 300),
            evidenceId: p.evidenceId,
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
          };
          break;
        }
        case 'review_authority': {
          requireSteward(s, user.id);
          if (!s.authority) fail('Submit an authority record first.');
          review(
            s.authority,
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'create_event':
        case 'update_event': {
          const event =
            op === 'update_event' ? find(s.events ?? [], p.id) : null;
          if (event) {
            if (event.createdBy !== user.id) requireSteward(s, user.id);
            if (blockedInteraction(s, user.id, event.createdBy))
              fail('This event is unavailable for your account.', 403);
            if (
              event.status !== 'scheduled' ||
              event.hidden ||
              event.startsAt <= now
            )
              fail('Only upcoming, visible events can be edited.');
            if (p.projectId !== undefined && p.projectId !== event.projectId)
              fail('Keep an existing event with its original project.');
          }
          const projectId = event?.projectId ?? p.projectId;
          const project = find(s.projects, projectId);
          if (project.status === 'cancelled') fail('Choose an active project.');
          const startsAt = integer(p.startsAt, 8640000000000000),
            endsAt = integer(p.endsAt, 8640000000000000);
          if (
            startsAt <= now ||
            endsAt <= startsAt ||
            endsAt - startsAt > 7 * 86400000
          )
            fail('Choose a future start and an end within seven days.');
          const visibility = choose(p.visibility, ['members', 'public']);
          if (visibility === 'public') requireSteward(s, user.id);
          const timeZone = required(p.timeZone, 100);
          try {
            new Intl.DateTimeFormat('en', { timeZone });
          } catch {
            fail('Choose a valid time zone.');
          }
          s.events ??= [];
          if (!event && s.events.length >= 200)
            fail('This co-op has reached its event limit.');
          const capacity = integer(p.capacity, 500);
          const going = (event?.rsvps ?? []).filter(
            (r) => r.response === 'going' && membership(s, r.userId),
          ).length;
          if (capacity && capacity < going)
            fail(
              'Capacity cannot be smaller than the current going responses.',
            );
          const details = {
            title: required(p.title, 160),
            summary: required(p.summary, 2000),
            meetingDetails: required(p.meetingDetails, 2000),
            startsAt,
            endsAt,
            timeZone,
            visibility,
            capacity,
          };
          if (event) {
            Object.assign(event, details, {
              updatedAt: now,
              updatedBy: user.id,
              calendarSequence: (event.calendarSequence ?? 0) + 1,
            });
          } else {
            s.events.push({
              ...details,
              id,
              projectId,
              status: 'scheduled',
              hidden: false,
              rsvps: [],
              createdBy: user.id,
              createdAt: now,
              calendarSequence: 0,
            });
          }
          break;
        }
        case 'cancel_event': {
          const event = find(s.events ?? [], p.id);
          if (event.createdBy !== user.id) requireSteward(s, user.id);
          if (event.status === 'cancelled')
            fail('This event is already cancelled.');
          event.status = 'cancelled';
          event.cancelReason = required(p.reason, 500);
          event.cancelledBy = user.id;
          event.cancelledAt = now;
          event.calendarSequence = (event.calendarSequence ?? 0) + 1;
          break;
        }
        case 'event_rsvp': {
          const event = find(s.events ?? [], p.id);
          if (blockedInteraction(s, user.id, event.createdBy))
            fail('This event is unavailable for your account.', 403);
          if (
            event.status !== 'scheduled' ||
            event.hidden ||
            event.endsAt <= now ||
            find(s.projects, event.projectId).status === 'cancelled'
          )
            fail('This event is no longer accepting responses.');
          const response = choose(p.response, [
            'going',
            'interested',
            'not_going',
          ]);
          const going = event.rsvps.filter(
            (x) =>
              x.userId !== user.id &&
              x.response === 'going' &&
              membership(s, x.userId),
          ).length;
          if (response === 'going' && event.capacity && going >= event.capacity)
            fail(
              'All available places are taken. Choose interested or check back later.',
            );
          event.rsvps = event.rsvps.filter((x) => x.userId !== user.id);
          event.rsvps.push({ userId: user.id, response, at: now });
          break;
        }
        case 'post_comment': {
          const update = find(s.updates, p.updateId);
          if (blockedInteraction(s, user.id, update.createdBy))
            fail('This discussion is unavailable for your account.', 403);
          if (update.hidden) fail('This discussion is unavailable.');
          s.comments ??= [];
          if (s.comments.length >= 1000)
            fail('This co-op has reached its discussion limit.');
          s.comments.push({
            id,
            updateId: update.id,
            text: required(p.text, 2000),
            author: member.name,
            createdBy: user.id,
            createdAt: now,
            hidden: false,
          });
          break;
        }
        case 'remove_comment': {
          const comment = find(s.comments ?? [], p.id);
          if (comment.createdBy !== user.id) requireSteward(s, user.id);
          comment.hidden = true;
          break;
        }
        case 'report_content': {
          const kind = choose(p.kind, ['update', 'comment', 'event']);
          const target = find(
            kind === 'update'
              ? s.updates
              : kind === 'comment'
                ? (s.comments ?? [])
                : (s.events ?? []),
            p.targetId,
          );
          if (target.hidden) fail('This content is already hidden.');
          s.reports ??= [];
          if (s.reports.length >= 500)
            fail(
              'This co-op has reached its report limit. Send a private operator report at /report/ for help.',
            );
          if (
            s.reports.some(
              (x) =>
                x.createdBy === user.id &&
                x.targetId === target.id &&
                x.kind === kind &&
                x.status === 'open',
            )
          )
            fail('Your report is already awaiting review.');
          s.reports.push({
            id,
            kind,
            targetId: target.id,
            reason: required(p.reason, 2000),
            status: 'open',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'resolve_report': {
          requireSteward(s, user.id);
          const report = find(s.reports ?? [], p.id);
          if (report.status !== 'open')
            fail('This report was already resolved.');
          const decision = choose(p.decision, ['hide', 'dismiss']);
          const target = find(
            report.kind === 'update'
              ? s.updates
              : report.kind === 'comment'
                ? (s.comments ?? [])
                : (s.events ?? []),
            report.targetId,
          );
          if (target.createdBy === user.id)
            fail(
              'Another steward must review a report about your content.',
              403,
            );
          if (decision === 'hide') target.hidden = true;
          report.status = decision === 'hide' ? 'hidden' : 'dismissed';
          report.note = required(p.note, 1000);
          report.reviewedAt = now;
          report.reviewedBy = user.id;
          break;
        }
        case 'post_update': {
          requireCreationAllowance(s, user.id, 'updates');
          // A post belongs to the whole co-op unless a project is chosen.
          const projectId = p.projectId ? find(s.projects, p.projectId).id : '';
          const visibility = choose(p.visibility, ['members', 'public']);
          if (visibility === 'public') requireSteward(s, user.id);
          s.updates.push({
            id,
            projectId,
            text: required(p.text, 2000),
            visibility,
            author: member.name,
            createdBy: user.id,
            createdAt: now,
            hidden: false,
            // PH3, PH4 (lib/post-photo.mjs): p.asset comes from the server's file table only
            ...(p.asset ? { photo: photoForPost(s, p.asset, p.alt, user.id) } : {}),
          });
          break;
        }
        case 'hide_update': {
          requireSteward(s, user.id);
          find(s.updates, p.id).hidden = true;
          break;
        }
        // RP1 (docs/SOCIAL_CORE.md): a member takes their own post back. Its words and photo go;
        // the replies other people wrote go out of view with it. While a report on it is open,
        // both stay with the stewards until they decide.
        case 'remove_own_update': {
          const post = find(s.updates, p.id);
          if (post.createdBy !== user.id) fail('You can only remove your own post.', 403);
          post.hidden = true;
          if (!(s.reports ?? []).some((r) => r.kind === 'update' && r.targetId === post.id && r.status === 'open')) {
            post.text = '';
            post.removedByAuthor = true;
            delete post.photo;
          }
          break;
        }
        case 'create_task': {
          requireCreationAllowance(s, user.id, 'tasks');
          find(s.projects, p.projectId);
          s.tasks.push({
            id,
            projectId: p.projectId,
            title: required(p.title, 200),
            due: optional(p.due, 10),
            status: 'open',
            assignee: null,
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'task_status': {
          const t = find(s.tasks, p.id);
          const status = choose(p.status, ['claimed', 'completed', 'open']);
          if (t.assignee && t.assignee !== user.id && !isSteward(s, user.id))
            fail('This action is assigned to another member.', 403);
          t.status = status;
          t.assignee = status === 'open' ? null : user.id;
          t.completedAt = status === 'completed' ? now : null;
          break;
        }
        case 'submit_agreement': {
          find(s.projects, p.projectId);
          const parcelIds = p.parcelIds ?? [];
          const coverage = agreementCoverageSnapshot(s, p.projectId, parcelIds);
          if (!coverage)
            fail(
              'Select the specific parcels this agreement covers within this project.',
            );
          for (const parcelId of parcelIds) {
            const parcel = find(s.parcels, parcelId);
            if (parcel.createdBy !== user.id) requireSteward(s, user.id);
            if (!parcelConsentIsCurrent(parcel))
              fail(
                'Record independently reviewed pooling consent for every covered parcel first.',
              );
          }
          s.agreements.push({
            id,
            projectId: p.projectId,
            kind: choose(p.kind, ['enrollment', 'easement', 'carbon_rights']),
            parcelIds: [...parcelIds].sort((a, b) => a.localeCompare(b)),
            parcelSnapshot: coverage,
            jurisdiction: required(p.jurisdiction, 120),
            holder: required(p.holder, 160),
            notes: required(p.notes, 3000),
            reference: safeLink(p.reference),
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
            reviewNote: '',
            recordingReference: '',
            executionReference: '',
          });
          break;
        }
        case 'review_agreement': {
          requireSteward(s, user.id);
          const a = find(s.agreements, p.id);
          if (['execution_recorded', 'revoked'].includes(a.status))
            fail(
              'Executed references are frozen; submit a new agreement to record amendments.',
            );
          if (a.createdBy === user.id)
            fail('Another steward must review the agreement.', 403);
          const status = choose(p.status, [
            'changes_requested',
            'reviewed',
            'execution_recorded',
          ]);
          if (status !== 'changes_requested' && !agreementIsCurrent(s, a))
            fail(
              'This agreement lacks current parcel coverage or pooling consent. Submit a new agreement for the current parcels.',
            );
          if (status === 'execution_recorded' && a.status !== 'reviewed')
            fail('Review the agreement before recording execution.');
          a.reviewNote = required(p.note, 2000);
          if (status === 'execution_recorded') {
            a.executionReference = required(p.executionReference, 300);
            if (a.kind === 'easement')
              a.recordingReference = required(p.recordingReference, 300);
          }
          a.status = status;
          a.reviewedBy = user.id;
          a.reviewedAt = now;
          break;
        }
        case 'revoke_agreement': {
          requireSteward(s, user.id);
          const agreement = find(s.agreements, p.id);
          if (agreement.status !== 'execution_recorded')
            fail('Only an executed agreement record can be revoked.');
          agreement.revocationReason = required(p.reason, 1000);
          agreement.status = 'revoked';
          agreement.revokedBy = user.id;
          agreement.revokedAt = now;
          break;
        }
        case 'submit_evidence': {
          find(s.projects, p.projectId);
          const asset = p.asset ?? null;
          if (asset && asset.uploaderId !== user.id)
            fail('You may only attach your own upload.', 403);
          s.evidence.push({
            id,
            projectId: p.projectId,
            title: required(p.title, 160),
            method: required(p.method, 200),
            period: required(p.period, 80),
            reference: safeLink(p.reference),
            notes: required(p.notes, 2000),
            asset,
            createdBy: user.id,
            createdAt: now,
            status: 'submitted',
          });
          if (!asset && !s.evidence.at(-1).reference)
            fail('Attach a file or an HTTPS evidence reference.');
          break;
        }
        case 'review_evidence': {
          requireSteward(s, user.id);
          const e = find(s.evidence, p.id);
          review(e, user.id, choose(p.decision, ['approve', 'reject']), now);
          e.reviewNote = required(p.note, 1500);
          break;
        }
        case 'propose_charter': {
          requireSteward(s, user.id);
          const electorate = s.members
            .filter((m) => m.status === 'active')
            .map((m) => m.id);
          if (
            !Array.isArray(p.shares) ||
            p.shares.length !== electorate.length ||
            p.shares.some((m) => !electorate.includes(m.id))
          )
            fail('Provide one share for every active member.');
          const shares = p.shares.map((m) => ({
            id: m.id,
            name: find(s.members, m.id).name,
            shareBps: integer(m.shareBps, 10000),
          }));
          allocateCents(0, shares, p.stewardshipBps, p.treasuryBps);
          const days = integer(p.days, 30);
          if (days < 1)
            fail(
              'Voting must stay open for at least one day unless everyone votes.',
            );
          s.proposals.push({
            id,
            title: required(p.title, 160),
            text: required(p.text, 4000),
            shares,
            stewardshipBps: p.stewardshipBps,
            treasuryBps: p.treasuryBps,
            electorate,
            quorum: Math.ceil((electorate.length * 2) / 3),
            closesAt: now + days * 86400000,
            status: 'open',
            votes: [],
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'vote': {
          const proposal = find(s.proposals, p.id);
          if (proposal.status !== 'open' || now >= proposal.closesAt)
            fail('Voting is closed.');
          if (!proposal.electorate.includes(member.id))
            fail('You are not in this proposal’s frozen electorate.', 403);
          const choice = choose(p.choice, ['approve', 'oppose', 'abstain']);
          proposal.votes = proposal.votes.filter(
            (v) => v.memberId !== member.id,
          );
          proposal.votes.push({ memberId: member.id, choice, at: now });
          break;
        }
        case 'close_proposal': {
          requireSteward(s, user.id);
          const proposal = find(s.proposals, p.id);
          if (proposal.status !== 'open')
            fail('This proposal is already closed.');
          if (
            now < proposal.closesAt &&
            proposal.votes.length < proposal.electorate.length
          )
            fail('Wait for the deadline or all eligible members to vote.');
          tallyProposal(s, proposal, now);
          break;
        }
        case 'record_lot': {
          requireSteward(s, user.id);
          find(s.projects, p.projectId);
          // HR1 (lib/readiness.mjs): the same list the ledger screen shows.
          const blocker = holdingBlockers(s, p.projectId)[0];
          if (blocker) fail(blocker.message);
          approvedEvidence(s, p.evidenceId, p.projectId);
          const start = integer(p.serialStart),
            end = integer(p.serialEnd);
          if (end < start || end - start + 1 > 1e9)
            fail('Invalid serial range.');
          const registry = required(p.registry, 100).toLowerCase(),
            program = required(p.program, 100).toLowerCase(),
            serialPrefix = required(p.serialPrefix, 200),
            vintage = required(p.vintage, 20);
          if (
            s.lots.some(
              (l) =>
                l.registry === registry &&
                l.program === program &&
                l.serialPrefix === serialPrefix &&
                Math.max(start, l.serialStart) <= Math.min(end, l.serialEnd),
            )
          )
            fail('This serial range overlaps an existing holding.');
          s.lots.push({
            id,
            projectId: p.projectId,
            registry,
            program,
            serialPrefix,
            vintage,
            method: required(p.method, 160),
            serialStart: start,
            serialEnd: end,
            units: end - start + 1,
            unit: 'tCO2e',
            evidenceId: p.evidenceId,
            reference: required(p.reference, 300),
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_lot': {
          requireSteward(s, user.id);
          review(
            find(s.lots, p.id),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'record_settlement': {
          requireSteward(s, user.id);
          const lot = find(s.lots, p.lotId);
          if (lot.status !== 'reviewed')
            fail('Review the issuance record first.');
          approvedEvidence(s, p.evidenceId, lot.projectId);
          const units = integer(p.units, 1e9),
            cents = integer(p.cents);
          if (!units || !cents) fail('Record positive units and settled cash.');
          const used = s.settlements
            .filter((x) => x.lotId === lot.id && x.status !== 'rejected')
            .reduce((sum, x) => sum + x.units, 0);
          if (used + units > lot.units)
            fail('The holding does not have enough uncommitted units.');
          const reference = required(p.reference, 300);
          if (s.settlements.some((x) => x.reference === reference))
            fail('This settlement reference is already recorded.');
          s.settlements.push({
            id,
            lotId: lot.id,
            units,
            cents,
            currency: s.currency ?? 'USD',
            reference,
            evidenceId: p.evidenceId,
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_settlement': {
          requireSteward(s, user.id);
          review(
            find(s.settlements, p.id),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'create_allocation': {
          requireSteward(s, user.id);
          const settlement = find(s.settlements, p.settlementId);
          if (settlement.status !== 'reviewed')
            fail('Review the settlement receipt first.');
          if (s.allocations.some((a) => a.settlementId === settlement.id))
            fail('This receipt already has an allocation.');
          const charter = find(s.charters, p.charterId);
          s.allocations.push({
            id,
            settlementId: settlement.id,
            charterId: charter.id,
            amounts: allocateCents(
              settlement.cents,
              charter.shares,
              charter.stewardshipBps,
              charter.treasuryBps,
            ),
            status: 'draft',
            createdBy: user.id,
            createdAt: now,
            payments: [],
            disbursements: [],
          });
          break;
        }
        case 'approve_allocation': {
          requireSteward(s, user.id);
          const a = find(s.allocations, p.id);
          if (a.createdBy === user.id)
            fail('Another steward must approve the allocation.', 403);
          if (a.status !== 'draft') fail('Allocation is already approved.');
          a.status = 'approved';
          a.approvedBy = user.id;
          a.approvedAt = now;
          break;
        }
        case 'record_payment': {
          requireSteward(s, user.id);
          const a = find(s.allocations, p.id);
          if (a.status !== 'approved') fail('Approve the allocation first.');
          const m = find(a.amounts.members, p.memberId);
          if (!m.cents) fail('No payment is due for this member.');
          if (
            a.payments.some(
              (x) => x.memberId === m.id && x.status !== 'rejected',
            )
          )
            fail('A payment record already exists for this member.');
          approvedEvidence(
            s,
            p.evidenceId,
            settlementProject(s, a.settlementId),
          );
          const reference = paymentReference(s, p.reference);
          a.payments.push({
            id,
            memberId: m.id,
            cents: m.cents,
            reference,
            evidenceId: p.evidenceId,
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_payment': {
          requireSteward(s, user.id);
          const a = find(s.allocations, p.id);
          review(
            find(a.payments, p.paymentId),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'record_disbursement': {
          requireSteward(s, user.id);
          const allocation = find(s.allocations, p.id);
          if (allocation.status !== 'approved')
            fail('Approve the allocation first.');
          const budget = choose(p.budget, ['stewardship', 'treasury']);
          const cents = integer(p.cents);
          if (!cents)
            fail('Record a positive completed external payment amount.');
          const available =
            allocationReconciliation(allocation)[budget]
              .remainingUnrecordedCents;
          if (cents > available)
            fail(
              'This payment exceeds the unrecorded amount in this allocation budget.',
            );
          approvedEvidence(
            s,
            p.evidenceId,
            settlementProject(s, allocation.settlementId),
          );
          const reference = paymentReference(s, p.reference);
          // HP4: a hosted-plan month is paid from the treasury, once.
          let month;
          if (p.planMonth !== undefined && p.planMonth !== null) {
            month = planMonth(p.planMonth);
            if (!month) fail('Write the plan month as YYYY-MM.');
            if (budget !== 'treasury')
              fail('The hosted plan is paid from the treasury budget.');
            if (planReceipts(s).some((receipt) => receipt.month === month))
              fail('A receipt already names this plan month.');
          }
          allocation.disbursements ??= [];
          allocation.disbursements.push({
            id,
            budget,
            cents,
            ...(month ? { planMonth: month } : {}),
            recipientLabel: required(p.recipientLabel, 200),
            purpose: required(p.purpose, 1000),
            reference,
            evidenceId: p.evidenceId,
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_disbursement': {
          requireSteward(s, user.id);
          const allocation = find(s.allocations, p.id);
          review(
            find(allocation.disbursements ?? [], p.disbursementId),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        case 'record_retirement': {
          requireSteward(s, user.id);
          const settlement = find(s.settlements, p.settlementId);
          if (settlement.status !== 'reviewed')
            fail('Select a reviewed settlement.');
          approvedEvidence(
            s,
            p.evidenceId,
            settlementProject(s, settlement.id),
          );
          const units = integer(p.units, 1e9);
          if (
            !units ||
            units +
              s.retirements
                .filter(
                  (x) =>
                    x.settlementId === settlement.id && x.status !== 'rejected',
                )
                .reduce((n, x) => n + x.units, 0) >
              settlement.units
          )
            fail('Retirement exceeds the recorded transferred units.');
          s.retirements.push({
            id,
            settlementId: settlement.id,
            units,
            beneficiary: required(p.beneficiary, 200),
            reference: required(p.reference, 300),
            evidenceId: p.evidenceId,
            status: 'submitted',
            createdBy: user.id,
            createdAt: now,
          });
          break;
        }
        case 'review_retirement': {
          requireSteward(s, user.id);
          review(
            find(s.retirements, p.id),
            user.id,
            choose(p.decision, ['approve', 'reject']),
            now,
          );
          break;
        }
        default:
          fail('Unknown operation.');
      }
  }
  // OJ2: going private, archived or restricted puts the co-op back to approval
  settleJoinPolicy(s);
  s.updatedAt = now;
  s.audit.push({
    id,
    sequence: s.audit.length + 1,
    action: op,
    actorId: user.id,
    at: now,
    // OJ3: the audit records an open join as such (OJ5 counts these)
    ...(openJoin ? { join: 'open' } : {}),
  });
  const capacityIssue = workspaceCapacityIssue(previous, s, user, input);
  if (capacityIssue) fail(capacityIssue, 409);
  return s;
}
export function publicWorkspace(s) {
  const profileNeedsReview = !!communityContentIssue('update_coop', s);
  const projects = s.projects
    .filter(
      (p) =>
        p.visibility === 'public' &&
        p.status !== 'cancelled' &&
        !communityContentIssue('create_project', p),
    )
    .map(({ id, name, summary, region, kind, status }) => ({
      id,
      name,
      summary,
      region,
      kind,
      status,
    }));
  return {
    id: s.id,
    name: profileNeedsReview ? 'Community co-op' : s.name,
    region: profileNeedsReview ? '' : s.region,
    country: profileNeedsReview ? '' : (s.country ?? ''),
    summary: profileNeedsReview
      ? 'This co-op profile is awaiting moderation.'
      : s.summary,
    // VL6: the short link, once the profile has passed moderation and nothing restricts it
    ...(s.link && !profileNeedsReview && !s.operatorRestriction ? { link: s.link } : {}),
    // DL3, DL4: a published design page only; a private share address never leaves the member view
    ...(publicDesign(s.design) && !profileNeedsReview && !s.operatorRestriction ? { design: publicDesign(s.design) } : {}),
    // OJ8: said only for a public, open, moderated, unrestricted co-op
    ...publicJoinPolicy(s, !profileNeedsReview),
    projects,
    events: (s.events ?? [])
      .filter(
        (e) =>
          e.visibility === 'public' &&
          !e.hidden &&
          !communityContentIssue('create_event', e) &&
          projects.some((p) => p.id === e.projectId),
      )
      .map(
        ({
          id,
          projectId,
          title,
          summary,
          startsAt,
          endsAt,
          timeZone,
          status,
        }) => ({
          id,
          projectId,
          title,
          summary,
          startsAt,
          endsAt,
          timeZone,
          status,
          ...(publicResult(
            s.events.find((e) => e.id === id),
            s.members,
          )
            ? {
                result: publicResult(
                  s.events.find((e) => e.id === id),
                  s.members,
                ),
              }
            : {}),
        }),
      ),
    organization:
      s.organization?.visibility === 'public' &&
      !communityContentIssue('update_organization', s.organization)
        ? s.organization
        : null,
    updates: s.updates
      .filter(
        (u) =>
          u.visibility === 'public' &&
          !u.hidden &&
          !communityContentIssue('post_update', u) &&
          // a post for the whole co-op belongs to no project
          (!u.projectId || projects.some((p) => p.id === u.projectId)),
      )
      .map(({ id, projectId, text, createdAt, photo }) => ({
        id,
        projectId,
        text,
        createdAt,
        ...(photo ? { photo: photoView(photo) } : {}),
      })),
    memberCount: s.members.filter((m) => m.status === 'active').length,
  };
}
export function memberView(s, userId) {
  const viewer = requireMember(s, userId);
  const steward = isSteward(s, userId);
  const capacity = workspaceCapacity(s);
  const copy = structuredClone(s);
  const reviewAvailable =
    steward && s.visibility !== 'archived' && !capacity.growthPaused;
  const canReview = (record, status = 'submitted', financial = false) =>
    !!(
      reviewAvailable &&
      (!financial || !s.financialRecordsRedactedAt) &&
      record.status === status &&
      record.createdBy &&
      record.createdBy !== userId
    );
  for (const records of [copy.observations ?? [], copy.analysisResults ?? []])
    for (const record of records) record.canReview = canReview(record);
  for (const record of copy.woodlandLayers ?? [])
    record.canReview = canReview(record);
  // A plan redacted by account erasure is a structural record only (E1 in lib/woodland.mjs).
  for (const record of copy.treatmentPlans ?? [])
    record.canReview =
      !record.erasureRedacted && record.check?.status === 'pass' && canReview(record);
  for (const records of [copy.lots, copy.settlements, copy.retirements])
    for (const record of records)
      record.canReview = canReview(record, 'submitted', true);
  for (const allocation of copy.allocations) {
    allocation.canReview = canReview(allocation, 'draft', true);
    for (const receipt of [
      ...(allocation.payments ?? []),
      ...(allocation.disbursements ?? []),
    ])
      receipt.canReview = canReview(receipt, 'submitted', true);
  }
  copy.members = copy.members
    .filter((m) => m.status === 'active' || steward || m.userId === userId)
    .map(({ userId: uid, ...m }) => ({ ...m, isYou: uid === userId }));
  copy.ownerId = undefined;
  copy.notices = participationNotices(s, userId);
  copy.participation = steward ? participationReport(s) : undefined;
  copy.careActions = (s.careActions ?? [])
    .filter((a) => steward || a.memberId === viewer.id)
    .map((a) => ({
      ...a,
      createdBy: undefined,
      history: a.history.map((h) => ({
        ...h,
        createdBy: undefined,
        reviewedBy: undefined,
      })),
      submission: a.submission
        ? { ...a.submission, createdBy: undefined }
        : undefined,
      canReview: !!(
        reviewAvailable &&
        a.status === 'submitted' &&
        a.submission?.createdBy !== userId
      ),
    }));
  copy.blocks = (s.blocks ?? [])
    .filter((b) => b.userId === userId)
    .map((b) => {
      const target = s.members.find((m) => m.userId === b.blockedUserId);
      return { memberId: target?.id, name: target?.name ?? 'Former member' };
    });
  copy.invitations = steward
    ? (copy.invitations ?? []).map(
        ({ tokenHash: _tokenHash, usedBy, ...i }) => ({
          ...i,
          used: !!usedBy,
        }),
      )
    : [];
  copy.partnerships = (s.partnerships ?? [])
    .map((p) => partnerParticipationView(s, p, userId))
    .filter(Boolean);
  copy.assessments = steward ? (copy.assessments ?? []) : [];
  // RC8 (lib/woodland-recreation.mjs): which woodlots a use crosses stays with stewards and
  // the members who recorded them.
  if (s.corridorUses)
    copy.corridorUses = s.corridorUses.map((use) =>
      useForViewer(structuredClone(use), {
        steward,
        userId,
        memberId: viewer.id,
        parcels: s.parcels ?? [],
      }),
    );
  // CP2 (lib/woodland-progress.mjs): corridor progress, with rows only for the woodlots this
  // viewer may see and counts for the rest. Derived for the view; never stored.
  const progress = corridorProgressByProject(s, { userId, steward });
  if (progress) copy.corridorProgress = progress;
  // SL6, SL7 (lib/shared-land.mjs): outlines their owners chose to show, and a count of the rest.
  copy.sharedLand = sharedLandView(s, userId, {
    steward,
    blocked: (owner) => blockedInteraction(s, userId, owner),
  });
  copy.parcels = copy.parcels
    .filter((p) => steward || p.createdBy === userId)
    // Whether the viewer recorded this woodlot: old-growth care forms depend on it (OG2, OG3).
    .map((p) => ({ ...p, mine: p.createdBy === userId }));
  // KG5 (lib/kept-ground.mjs): kept ground is seen as its woodlot is, by its member and stewards.
  if (copy.keptGround) {
    copy.keptGround = copy.keptGround.filter((k) =>
      copy.parcels.some((p) => p.id === k.parcelId),
    );
    if (!copy.keptGround.length) delete copy.keptGround;
  }
  // OP4 (lib/open-part.mjs): a part is seen as its land is.
  dropOpenParts(copy, (landId) => !copy.parcels.some((p) => p.id === landId));
  // LV1, LV3 (lib/living-valley.mjs): marks as their land is; the place the drawing began at stays here.
  dropValleyMarks(copy, (landId) => !copy.parcels.some((p) => p.id === landId));
  if (copy.livingValley) copy.livingValley = { at: copy.livingValley.at };
  copy.satelliteSearches = (copy.satelliteSearches ?? []).filter((x) =>
    copy.parcels.some((p) => p.id === x.parcelId),
  );
  // LH2, LH4: reviewed helpers for every member; a help request only for the member who made it.
  copy.helpers = helpersForViewer(copy.helpers, { userId, steward });
  copy.helpRequests = requestsForViewer(copy.helpRequests, userId);
  // FD10: a design stays with those who can see its parcel; one its owner shared is shown to
  // other members without the parcel it belongs to.
  // FD12: a steward sees the land to review it, but a landowner's own plan stays theirs until
  // shared: of another landowner's plans a steward sees only their own proposals and shared ones.
  copy.fieldDesigns = (copy.fieldDesigns ?? []).flatMap((x) => {
    const parcel = copy.parcels.find((p) => p.id === x.parcelId);
    const ownLand = parcel?.createdBy === userId;
    if (parcel && (ownLand || x.createdBy === userId || (x.shared && x.accepted)))
      return [x];
    return x.shared && x.accepted ? [sharedDesignView(x)] : [];
  });
  copy.analysisJobs = (copy.analysisJobs ?? []).filter((x) =>
    copy.parcels.some((p) => p.id === x.parcelId),
  );
  copy.analysisResults = (copy.analysisResults ?? []).filter((x) =>
    copy.parcels.some((p) => p.id === x.parcelId),
  );
  copy.observations = (copy.observations ?? []).filter((x) =>
    copy.parcels.some((p) => p.id === x.parcelId),
  );
  copy.agreements = copy.agreements.filter(
    (a) => steward || a.createdBy === userId,
  );
  copy.evidence = copy.evidence.filter(
    (e) => steward || e.createdBy === userId,
  );
  copy.evidence.forEach((e) => {
    if (e.asset) {
      delete e.asset.objectKey;
      delete e.asset.uploaderId;
    }
  });
  // Stewards retain reported material for moderation; their personal feed is
  // filtered by the client. Other members never receive blocked social content.
  const visibleSocial = (record) =>
    steward || !blockedInteraction(s, userId, record.createdBy);
  copy.updates = copy.updates
    .filter((u) => (!u.hidden || steward) && visibleSocial(u))
    .map((u) => ({
      ...u,
      ...(u.photo ? { photo: photoView(u.photo) } : {}),
      isYou: u.createdBy === userId,
      authorMemberId: s.members.find((m) => m.userId === u.createdBy)?.id,
      blocked: blockedInteraction(s, userId, u.createdBy),
    }));
  copy.events = (copy.events ?? [])
    .filter((e) => (!e.hidden || steward) && visibleSocial(e))
    .map(
      ({
        createdBy,
        cancelledBy: _cancelledBy,
        updatedBy: _updatedBy,
        rsvps,
        ...e
      }) => ({
        ...e,
        result:
          e.result && !blockedInteraction(s, userId, e.result.createdBy)
            ? {
                ...e.result,
                createdBy: undefined,
                reviewedBy: undefined,
                attendeeIds:
                  steward || createdBy === userId ? e.result.attendeeIds : [],
                canReview: !!(
                  reviewAvailable &&
                  e.result.status === 'submitted' &&
                  e.result.createdBy !== userId
                ),
              }
            : undefined,
        authorMemberId: s.members.find((m) => m.userId === createdBy)?.id,
        blocked: blockedInteraction(s, userId, createdBy),
        isOrganizer: createdBy === userId,
        goingCount: rsvps.filter(
          (x) => x.response === 'going' && membership(s, x.userId),
        ).length,
        yourResponse: rsvps.find((x) => x.userId === userId)?.response ?? '',
        attendees:
          steward || createdBy === userId
            ? rsvps
                .filter((x) => membership(s, x.userId))
                .map((x) => ({
                  name: membership(s, x.userId).name,
                  response: x.response,
                }))
            : [],
      }),
    );
  copy.comments = (copy.comments ?? [])
    .filter(
      (c) =>
        (!c.hidden || steward) &&
        visibleSocial(c) &&
        copy.updates.some((u) => u.id === c.updateId),
    )
    .map(({ createdBy, ...c }) => ({
      ...c,
      authorMemberId: s.members.find((m) => m.userId === createdBy)?.id,
      isYou: createdBy === userId,
      blocked: blockedInteraction(s, userId, createdBy),
    }));
  copy.reports = (copy.reports ?? [])
    .filter((r) => steward || r.createdBy === userId)
    .map(({ createdBy, reviewedBy: _reviewedBy, ...r }) => ({
      ...r,
      isYou: createdBy === userId,
    }));
  copy.audit = copy.audit.map(
    ({
      actorId,
      requestHash: _requestHash,
      stateHash: _stateHash,
      commitmentNonce: _commitmentNonce,
      ...a
    }) => ({
      ...a,
      actor:
        s.members.find((m) => m.userId === actorId)?.name ?? 'Former member',
    }),
  );
  return {
    state: copy,
    capacity,
    role: viewer.role,
    memberId: viewer.id,
    isOwner: s.ownerId === userId,
  };
}
