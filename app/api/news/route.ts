import { authenticated, failure, json } from '@/server/workspaces';
import { newsSoFar } from '@/server/social';
export const dynamic = 'force-dynamic';
/** What is new for this person since a moment, for the phone apps' own notifications (NW1 to NW5). */
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    return json(await newsSoFar(user.id, new URL(request.url).searchParams.get('after')));
  } catch (e) {
    return failure(e);
  }
}
