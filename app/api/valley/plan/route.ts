import { failure, DomainError } from '@/server/workspaces';
import { planOf } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** A valley plan, reviewed or living (VP3, VP4): shapes, heights and ground, the same for everyone. */
export async function GET(request: Request) {
  try {
    const plan = await planOf(new URL(request.url).searchParams.get('slug') ?? '');
    if (!plan) throw new DomainError('There is no plan here.', 404);
    // The address carries the version, so a browser may keep it.
    return Response.json(plan, { headers: { 'cache-control': 'public, max-age=86400' } });
  } catch (e) {
    return failure(e);
  }
}
