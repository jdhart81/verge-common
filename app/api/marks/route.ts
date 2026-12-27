import { authenticated, body, failure, guardOrigin, json } from '@/server/workspaces';
import { marksOf, saveMarks } from '@/server/marks';
export const dynamic = 'force-dynamic';
/** A person's own field marks, and nobody else's (FM1 in lib/land-marks.mjs). */
export async function GET() {
  try {
    const user = await authenticated();
    return json({ marks: await marksOf(user.id) });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const { marks } = await body(request);
    return json({ results: await saveMarks(user.id, marks) });
  } catch (e) {
    return failure(e);
  }
}
