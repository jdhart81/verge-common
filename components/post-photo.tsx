'use client';
// A photo on a post, in the browser: choosing, redrawing and showing it. The rules are in
// lib/post-photo.mjs. Redrawing on a canvas turns the picture upright and leaves out everything
// the camera wrote into the file, the place included (PH1).
import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ControlLabel } from '@/components/ui/label';

const LONG_SIDE = 1600;
export type ChosenPhoto = { blob: Blob; preview: string; uploadId: string };

export async function redrawPhoto(file: File): Promise<Blob> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That photo could not be read here. Choose a JPEG, PNG or WebP photo.');
  }
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  if (!blob) throw new Error('That photo could not be prepared. Choose another one.');
  return blob;
}

/** Stores the photo and answers its id for the post. Safe to repeat for the same choice. */
export async function uploadPhoto(coopId: string, photo: ChosenPhoto): Promise<string> {
  const form = new FormData();
  form.set('file', new File([photo.blob], 'photo.jpg', { type: 'image/jpeg' }));
  const r = await fetch(`/api/files?workspace=${encodeURIComponent(coopId)}&uploadId=${photo.uploadId}&for=post`, { method: 'POST', body: form });
  const v = (await r.json()) as { id: string; error?: string };
  if (!r.ok) throw new Error(v.error ?? 'The photo could not be saved. Try again.');
  return v.id;
}

export function PhotoPicker({
  photo,
  onChange,
  alt,
  onAlt,
  disabled,
}: {
  photo: ChosenPhoto | null;
  onChange: (photo: ChosenPhoto | null) => void;
  alt: string;
  onAlt: (alt: string) => void;
  disabled?: boolean;
}) {
  const [message, setMessage] = useState('');
  const preview = photo?.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <div className="photo-picker">
      {photo ? (
        <>
          {/* A local preview of the member's own file; there is nothing for an image service to do. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.preview} alt="Your choice, ready to post" className="post-photo" />
          <ControlLabel>
            What does it show? (optional, for people who can’t see it)
            <Input value={alt} maxLength={200} onChange={(e) => onAlt(e.target.value)} />
          </ControlLabel>
          <Button type="button" variant="outline" disabled={disabled} onClick={() => { onChange(null); onAlt(''); }}>
            Remove photo
          </Button>
          <p className="small">
            Where it was taken is removed from the file. Check that nobody is in it who has not agreed.
          </p>
        </>
      ) : (
        <label className="photo-choose">
          <Camera size={18} aria-hidden="true" /> Add a photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
            disabled={disabled}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setMessage('');
              try {
                const blob = await redrawPhoto(file);
                onChange({ blob, preview: URL.createObjectURL(blob), uploadId: crypto.randomUUID() });
              } catch (error) {
                setMessage((error as Error).message);
              }
            }}
          />
        </label>
      )}
      {message && <p role="alert" className="form-error">{message}</p>}
    </div>
  );
}

export function PostPhoto({ coopId, postId, alt }: { coopId: string; postId: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="post-photo" loading="lazy" src={`/api/photos?coop=${coopId}&post=${postId}`} alt={alt || 'Photo with this post'} />
  );
}
