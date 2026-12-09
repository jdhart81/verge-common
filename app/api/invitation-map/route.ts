// The corridor map an invitation may carry (lib/invitation-map.mjs, IM1-IM5). The holder of a
// live invitation link asks for it before joining, signed in or not. Nothing is written.
import { guardOrigin, body, load, json, failure } from '@/server/workspaces';
import { invitationMap, MAP_REFUSED } from '@/lib/invitation-map.mjs';
export const dynamic = 'force-dynamic';
async function digest(token: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
    ),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const data = await body(request);
    // IM2: a malformed request, a missing co-op and an unshared map all read the same.
    if (
      typeof data.id !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(data.id) ||
      typeof data.token !== 'string' ||
      !/^[0-9a-f-]{72}$/.test(data.token)
    )
      return json(MAP_REFUSED);
    let state: unknown;
    try {
      ({ state } = await load(data.id));
    } catch {
      return json(MAP_REFUSED);
    }
    return json(invitationMap(state, await digest(data.token), Date.now()));
  } catch (e) {
    return failure(e);
  }
}
