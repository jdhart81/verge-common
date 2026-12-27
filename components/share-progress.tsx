'use client';
// "Share our progress" on Home: a plain picture of a co-op's own totals, made in the browser and
// shared by the member (lib/share-picture.mjs, SP1 to SP5). Nothing is sent by this screen.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ControlLabel } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { PICTURE_SIZE, progressSvg } from '@/lib/share-picture.mjs';

type Words = { title: string; headline: string; name: string; facts: string[]; text: string; url: string; caption: string; progress: { joined: number; woodlots: number } | null; error?: string };
const source = (words: Words) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(progressSvg(words))}`;

async function picture(words: Words): Promise<File> {
  const image = new Image();
  image.src = source(words);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_SIZE.width;
  canvas.height = PICTURE_SIZE.height;
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('This browser could not make the picture.');
  return new File([blob], 'our-co-op.png', { type: 'image/png' });
}

export function ShareProgress({ coops }: { coops: { id: string; name: string }[] }) {
  const [coopId, setCoopId] = useState(coops[0]?.id ?? '');
  const [words, setWords] = useState<Words | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  if (!coops.length) return null;
  const coop = coops.find((c) => c.id === coopId) ?? coops[0];
  async function make() {
    setBusy(true); setStatus('');
    try {
      const r = await fetch(`/api/share?coop=${coop.id}`);
      const value = (await r.json()) as Words;
      if (!r.ok) throw new Error(value.error ?? 'That did not work. Try again.');
      setWords(value);
    } catch (e) { setStatus((e as Error).message); }
    setBusy(false);
  }
  async function share(w: Words) {
    setBusy(true); setStatus('');
    try {
      const file = await picture(w);
      const data = { title: w.title, text: `${w.text}\n${w.url}`, files: [file] };
      if (navigator.canShare?.(data)) await navigator.share(data);
      else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file); link.download = file.name; link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        await navigator.clipboard.writeText(data.text).then(() => setStatus('Picture saved and the words copied.'), () => setStatus('Picture saved.'));
      }
    } catch (e) { if ((e as Error).name !== 'AbortError') setStatus((e as Error).message); }
    setBusy(false);
  }
  return (
    <section className="panel" id="share-progress">
      <h2>Share our progress</h2>
      <p>A picture of your co-op’s own totals, with no names or land on it. You choose where it goes.</p>
      {coops.length > 1 && (
        <ControlLabel>
          Which co-op?
          <NativeSelect value={coop.id} onChange={(e) => { setCoopId(e.target.value); setWords(null); setStatus(''); }}>
            {coops.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
          </NativeSelect>
        </ControlLabel>
      )}
      {words ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mt-4 w-full rounded" src={source(words)} alt={`${words.headline}. ${words.facts.join(', ')}.`} />
          <p className="small">{words.text}</p>
          <Button type="button" className="mt-4" disabled={busy} onClick={() => void share(words)}>Share this picture</Button>
        </>
      ) : (
        <Button type="button" variant="outline" className="mt-4" disabled={busy} onClick={() => void make()}>{busy ? 'Making it…' : 'Make the picture'}</Button>
      )}
      <output>{status}</output>
    </section>
  );
}
