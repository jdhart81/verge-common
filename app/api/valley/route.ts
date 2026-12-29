import { failure, identity, json } from '@/server/workspaces';
import { valleyFor, valleyOfTown } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** A co-op's valley, or a town's before it has a co-op (docs/FRONT_DOOR.md): its plan, the person's own land and part, and the shared count (docs/PICK_YOUR_PART.md). */
export async function GET(request: Request) {
  try {
    const user = await identity();
    const query = new URL(request.url).searchParams, town = query.get('town');
    return json({ ...(await (town ? valleyOfTown(user?.id ?? null, town) : valleyFor(user?.id ?? null, query.get('coop') ?? ''))), signedIn: !!user });
  } catch (e) {
    return failure(e);
  }
}
