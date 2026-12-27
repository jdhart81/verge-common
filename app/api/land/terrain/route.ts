import { authenticated, failure, json } from '@/server/workspaces';
import { terrainFor } from '@/server/terrain';
export const dynamic = 'force-dynamic';
/** Slope, contours and where water gathers on one piece of the person's own land. */
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    return json(await terrainFor(user.id, new URL(request.url).searchParams.get('land') ?? ''));
  } catch (e) {
    return failure(e);
  }
}
