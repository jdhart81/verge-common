'use client';
// "Share the picture": the member posts the living picture themselves (lib/share-picture.mjs,
// SP1-SP5). The image is made in the browser from the drawing already on the page; nothing is
// sent anywhere by this screen.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  PICTURE_SIZE,
  pictureSvg,
  shareWords,
} from '@/lib/share-picture.mjs';

type Words = {
  title: string;
  headline: string;
  name: string;
  facts: string[];
  text: string;
  url: string;
  caption: string;
};

const PAINT = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
];

// The drawing on the page takes its colors from the stylesheet; an image needs them written in.
function drawingMarkup(): string {
  const live = document.querySelector('[data-living-land] svg');
  if (!live) throw new Error('The picture is not on this page.');
  const copy = live.cloneNode(true) as SVGElement;
  const from = [live, ...live.querySelectorAll('*')],
    to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((el, i) => {
    const style = getComputedStyle(el);
    for (const name of PAINT)
      (to[i] as SVGElement).setAttribute(name, style.getPropertyValue(name));
    (to[i] as SVGElement).removeAttribute('class');
  });
  return copy.innerHTML;
}

async function pictureFile(words: Words): Promise<File> {
  const svg = pictureSvg(drawingMarkup(), words);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_SIZE.width;
  canvas.height = PICTURE_SIZE.height;
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/png'),
  );
  if (!blob) throw new Error('The picture could not be made.');
  return new File([blob], 'vergecommon-picture.png', { type: 'image/png' });
}

export function SharePicture({
  coopId,
  state,
}: {
  coopId: string;
  state: unknown;
}) {
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  if (typeof location === 'undefined') return null;
  let words: Words | null = null;
  try {
    words = shareWords(state, { coopId, origin: location.origin }) as Words | null;
  } catch {
    words = null;
  }
  if (!words) return null;
  const ready = words;

  async function share() {
    setBusy(true);
    setSaid('');
    try {
      const file = await pictureFile(ready);
      const packet = {
        files: [file],
        title: ready.title,
        text: ready.text,
        url: ready.url,
      };
      if (
        typeof navigator.share === 'function' &&
        navigator.canShare?.(packet)
      ) {
        try {
          await navigator.share(packet);
        } catch {
          // the member closed the share sheet; nothing was sent
        }
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(link.href);
      try {
        await navigator.clipboard.writeText(`${ready.text}\n${ready.url}`);
        setSaid('Picture saved, and the words are copied. Post them yourself.');
      } catch {
        setSaid('Picture saved. Post it yourself.');
      }
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="land-share" data-share-picture>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void share()}
      >
        Share this picture
      </Button>
      <span className="small">
        {said ||
          'You post it yourself. It shows no place and no names of people.'}
      </span>
    </div>
  );
}
