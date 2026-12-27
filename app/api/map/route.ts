import { authenticated, failure, json } from '@/server/workspaces';
import { mapFor } from '@/server/social';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await authenticated();
    return json(await mapFor(user.id));
  } catch (e) {
    return failure(e);
  }
}
