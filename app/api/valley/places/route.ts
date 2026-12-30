import { failure, json } from '@/server/workspaces';
import { placesLike, placesNear } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** Towns and public co-ops by name, or the towns around a rounded place (AN1 in docs/FRONT_DOOR.md). Public, and nothing is kept. */
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams, near = query.get('near');
    return json(near ? placesNear(near) : await placesLike(query.get('q') ?? ''));
  } catch (e) {
    return failure(e);
  }
}
