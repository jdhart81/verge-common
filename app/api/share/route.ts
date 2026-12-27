import { authenticated, failure, json } from '@/server/workspaces';
import { shareFor } from '@/server/social';
export const dynamic = 'force-dynamic';
/** The words and picture facts a member may share about their co-op (lib/share-picture.mjs, SP1 to SP5). */
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    const url = new URL(request.url);
    return json(await shareFor(user.id, url.origin, url.searchParams.get('coop') ?? ''));
  } catch (e) {
    return failure(e);
  }
}
