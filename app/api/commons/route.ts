import { getD1 } from '@/db/d1';
import { commonsFeed } from '@/lib/commons-feed.mjs';
import { failure, json } from '@/server/workspaces';
export const dynamic = 'force-dynamic';
/** What anyone can see before joining (docs/OPEN_DOOR.md). No sign-in is read. */
export async function GET() {
  try {
    const { results } = await getD1()
      .prepare("SELECT state_json FROM workspaces WHERE visibility = 'public' ORDER BY updated_at DESC LIMIT 60")
      .all<{ state_json: string }>();
    return json(commonsFeed(results.map((r) => JSON.parse(r.state_json))));
  } catch (e) {
    return failure(e);
  }
}
