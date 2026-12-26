import { authenticated, failure, json } from '@/server/workspaces';
import { feedFor } from '@/server/social';
import { feedPage } from '@/lib/social-feed.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    const url = new URL(request.url);
    return json(await feedFor(user.id, url.origin, feedPage(url.searchParams)));
  } catch (e) {
    return failure(e);
  }
}
