import { failure, identity, json } from '@/server/workspaces';
import { valleyFor } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** A co-op's valley: its plan, the person's own land and part, and the shared count (docs/PICK_YOUR_PART.md). */
export async function GET(request: Request) {
  try {
    const user = await identity();
    return json({ ...(await valleyFor(user?.id ?? null, new URL(request.url).searchParams.get('coop') ?? '')), signedIn: !!user });
  } catch (e) {
    return failure(e);
  }
}
