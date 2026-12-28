import { authenticated, body, failure, guardOrigin, json } from '@/server/workspaces';
import { savePart } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** Add, change or take back the part of the plan a person is open to adding on their own land. */
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    return json(await savePart(user, await body(request)));
  } catch (e) {
    return failure(e);
  }
}
