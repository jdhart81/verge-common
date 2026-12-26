import { env } from 'cloudflare:workers';
import { getD1 } from '@/db/d1';
import {
  authenticated,
  DomainError,
  failure,
  guardOrigin,
  json,
  load,
} from '@/server/workspaces';
import {
  cleanupExpiredUploads,
  discardUpload,
  persistUpload,
  validateUploadId,
} from '@/server/evidence-uploads.mjs';
import { requireMember, isSteward } from '@/lib/network.mjs';
import { cleanPhoto, photoName, PHOTO_BYTES } from '@/lib/post-photo.mjs';
export const dynamic = 'force-dynamic';
const UPLOADER_BYTE_QUOTA = 500 * 1024 * 1024;
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const id = new URL(request.url).searchParams.get('workspace') ?? '';
    const uploadId = new URL(request.url).searchParams.get('uploadId');
    validateUploadId(uploadId);
    const forPost = new URL(request.url).searchParams.get('for') === 'post';
    const { state } = await load(id);
    requireMember(state, user.id);
    if (state.visibility === 'archived')
      throw new DomainError('Co-op is archived.');
    if (Number(request.headers.get('content-length') ?? 0) > 5 * 1024 * 1024)
      throw new DomainError('File must be no larger than 4 MB.', 413);
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size < 1 || file.size > 4 * 1024 * 1024)
      throw new DomainError('Choose a file no larger than 4 MB.');
    const allowed = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
    ];
    if (!allowed.includes(file.type))
      throw new DomainError('Use PDF, PNG, JPEG, WebP, or plain text.');
    if (forPost && file.size > PHOTO_BYTES)
      throw new DomainError('Choose a photo no larger than 2 MB.', 413);
    // PH1, PH2: only the picture itself is stored; its type is read from the file, not the sender.
    const photo = forPost ? cleanPhoto(new Uint8Array(await file.arrayBuffer())) : null;
    const db = getD1();
    await cleanupExpiredUploads(db, env.EVIDENCE, { workspaceId: id });
    // Per-person storage quota across every co-op, so one account cannot
    // fill the server's disk with permanently attached evidence.
    const used = await db
      .prepare(
        'SELECT COALESCE(SUM(size), 0) AS total FROM assets WHERE uploader_id = ?',
      )
      .bind(user.id)
      .first<{ total: number }>();
    if (Number(used?.total ?? 0) + file.size > UPLOADER_BYTE_QUOTA)
      throw new DomainError(
        'You have reached your 500 MB evidence storage limit. Remove unused files or contact support.',
        413,
      );
    const bytes = photo ? photo.bytes : new Uint8Array(await file.arrayBuffer());
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (b) => b.toString(16).padStart(2, '0'),
    ).join('');
    const filename = photo
      ? photoName(photo.type)
      : file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'evidence';
    const receipt = await persistUpload(
      db,
      env.EVIDENCE,
      {
        workspaceId: id,
        uploaderId: user.id,
        filename,
        originalFilename: photo ? filename : file.name,
        contentType: photo ? photo.type : file.type,
        sha256,
        size: bytes.byteLength,
        createdAt: Date.now(),
      },
      bytes,
      uploadId,
    );
    return json(receipt, receipt.repeated ? 200 : 201);
  } catch (e) {
    return failure(e);
  }
}
export async function GET(request: Request) {
  try {
    const user = await authenticated();
    const id = new URL(request.url).searchParams.get('id');
    const asset = await getD1()
      .prepare('SELECT * FROM assets WHERE id = ?')
      .bind(id)
      .first<{
        workspace_id: string;
        uploader_id: string;
        object_key: string;
        filename: string;
        content_type: string;
      }>();
    if (!asset) throw new DomainError('File not found.', 404);
    const { state } = await load(asset.workspace_id);
    requireMember(state, user.id);
    if (asset.uploader_id !== user.id && !isSteward(state, user.id))
      throw new DomainError('File not found.', 404);
    const object = await env.EVIDENCE.get(asset.object_key);
    if (!object) throw new DomainError('File not found.', 404);
    return new Response(object.body, {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${asset.filename}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (e) {
    return failure(e);
  }
}

export async function DELETE(request: Request) {
  try {
    guardOrigin(request);
    const user = await authenticated();
    const assetId = new URL(request.url).searchParams.get('id') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(assetId))
      throw new DomainError('Invalid upload ID.');
    return json(
      await discardUpload(getD1(), env.EVIDENCE, { assetId, userId: user.id }),
    );
  } catch (e) {
    return failure(e);
  }
}
