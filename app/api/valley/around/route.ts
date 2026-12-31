import { failure, DomainError } from '@/server/workspaces';
export const dynamic = 'force-dynamic';
type Around = { get(slug: string): Promise<object | null> };
/** What is already in a landscape (docs/THREE_LAYERS.md): the same for everyone, and about no one's land. */
export async function GET(request: Request) {
  try {
    const kept = (globalThis as unknown as Record<symbol, Around | undefined>)[Symbol.for('vergecommon.landscape-around')];
    if (!kept) throw new DomainError('Nothing is gathered here.', 404);
    const file = await kept.get(new URL(request.url).searchParams.get('slug') ?? '');
    // 202: it is being gathered, so the page asks again in a while
    return file ? Response.json(file, { headers: { 'cache-control': 'public, max-age=86400' } }) : Response.json({ gathering: true }, { status: 202, headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return failure(e);
  }
}
