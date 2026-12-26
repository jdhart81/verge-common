import { env } from 'cloudflare:workers';
import { getD1 } from '@/db/d1';
import { DomainError, failure, identity, load, publicWorkspace } from '@/server/workspaces';
import { visiblePhoto } from '@/lib/social-feed.mjs';
export const dynamic = 'force-dynamic';
/** The photo on a post, for whoever may read that post (PV1 in docs/SOCIAL_CORE.md). */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const coop = params.get('coop') ?? '', post = params.get('post') ?? '';
    const missing = () => new DomainError('Photo not found.', 404);
    if (!/^[0-9a-f-]{36}$/.test(coop) || !/^[0-9a-f-]{36}$/.test(post)) throw missing();
    const user = await identity();
    const { state } = await load(coop).catch(() => {
      throw missing();
    });
    const photo = visiblePhoto(state, user?.id ?? null, post, () => publicWorkspace(state).updates);
    if (!photo) throw missing();
    const asset = await getD1()
      .prepare('SELECT object_key, content_type FROM assets WHERE id = ? AND workspace_id = ?')
      .bind(photo.assetId, coop)
      .first<{ object_key: string; content_type: string }>();
    const object = asset && (await env.EVIDENCE.get(asset.object_key));
    if (!asset || !object || !['image/jpeg', 'image/png', 'image/webp'].includes(asset.content_type)) throw missing();
    return new Response(object.body, {
      headers: {
        'content-type': asset.content_type,
        'content-disposition': 'inline',
        'content-security-policy': "default-src 'none'; sandbox",
        'cross-origin-resource-policy': 'same-origin',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
