// Test help only: adds the sample member's part of the path, so a steward has something to hear
// about (SN3). node scripts/mobile-add-part.mjs <demo.json>, against a private test server.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { piecesMark, valleyPieces } from '../lib/valley-part.mjs';

const demo = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (!['127.0.0.1', 'localhost'].includes(new URL(demo.origin).hostname)) throw new Error('Only for a server on this computer.');
const headers = { origin: demo.origin, 'content-type': 'application/json', authorization: `Bearer ${demo.member.token}` };
const get = async (path) => (await fetch(demo.origin + path, { headers })).json();
const valley = await get(`/api/valley?coop=${demo.coopId}`), land = valley.mine[0];
if (!valley.plan) throw new Error('This server has no plan for the sample co-op.');
const plan = await get(`/api/valley/plan?slug=${valley.plan.slug}&v=${encodeURIComponent(valley.plan.version)}`), pieces = valleyPieces(land.ring, plan);
const answer = await fetch(`${demo.origin}/api/valley/part`, { method: 'POST', headers, body: JSON.stringify({ coopId: demo.coopId, landId: land.landId, version: plan.version, mark: piecesMark(pieces), picks: pieces.pieces.map((p) => p.id), requestId: randomUUID() }) });
console.log(answer.status, (await answer.json()).error ?? 'added');
