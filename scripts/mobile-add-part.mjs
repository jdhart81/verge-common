// Test help only: adds the sample member's part of the path, so a steward has something to hear
// about (SN3). node scripts/mobile-add-part.mjs <demo.json> [address of the server], against a private test server.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { piecesMark, valleyPieces } from '../lib/valley-part.mjs';

const demo = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const address = process.argv[3] ?? demo.origin;
if (!['127.0.0.1', 'localhost'].includes(new URL(address).hostname)) throw new Error('Only for a server on this computer.');
// By node:http, since the server answers only to the name it was started with
const ask = (path, body) => new Promise((done, failed) => {
  const headers = { host: new URL(demo.origin).host, origin: demo.origin, 'content-type': 'application/json', authorization: `Bearer ${demo.member.token}` };
  const sent = request(address + path, { method: body ? 'POST' : 'GET', headers }, (answer) => {
    let text = ''; answer.setEncoding('utf8'); answer.on('data', (d) => { text += d; }); answer.on('end', () => done({ status: answer.statusCode, value: JSON.parse(text) }));
  });
  sent.on('error', failed); sent.end(body && JSON.stringify(body));
});
const get = async (path) => (await ask(path)).value;
const valley = await get(`/api/valley?coop=${demo.coopId}`), land = valley.mine[0];
if (!valley.plan) throw new Error('This server has no plan for the sample co-op.');
const plan = await get(`/api/valley/plan?slug=${valley.plan.slug}&v=${encodeURIComponent(valley.plan.version)}`), pieces = valleyPieces(land.ring, plan);
const answer = await ask('/api/valley/part', { coopId: demo.coopId, landId: land.landId, version: plan.version, mark: piecesMark(pieces), picks: pieces.pieces.map((p) => p.id), requestId: randomUUID() });
console.log(answer.status, answer.value.error ?? 'added');
