import { authenticated, body, failure, guardOrigin, json } from '@/server/workspaces';
import { savePart, valleyAction } from '@/server/valley';
export const dynamic = 'force-dynamic';
/** Add, change or take back the part of the plan a person is open to adding, and the page's other steps (docs/LIVING_VALLEY.md). */
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const input = await body(request);
    return json(await (input?.do ? valleyAction(user, input) : savePart(user, input)));
  } catch (e) {
    return failure(e);
  }
}
