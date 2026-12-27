import { authenticated, body, failure, guardOrigin, json } from '@/server/workspaces';
import { addLandFor } from '@/server/land';
import { mapFor } from '@/server/social';
export const dynamic = 'force-dynamic';
/** Adds one piece of land and answers with the map that now holds it (docs/LAND_MAP.md). */
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const added = await addLandFor(user, await body(request));
    return json({ ...added, map: await mapFor(user.id) }, 201);
  } catch (e) {
    return failure(e);
  }
}
