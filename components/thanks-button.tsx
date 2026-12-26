'use client';
import { useState } from 'react';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
/** TH1, TH2 (lib/social-feed.mjs): one thanks per member per post; a count, never names. */
export function ThanksButton({
  coopId,
  postId,
  count,
  you,
  own,
}: {
  coopId: string;
  postId: string;
  count: number;
  you: boolean;
  own: boolean;
}) {
  const [now, setNow] = useState({ count, you });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const words = now.count === 1 ? '1 neighbor said thanks' : `${now.count} neighbors said thanks`;
  if (own) return now.count ? <span className="small thanks-count"><Heart size={16} aria-hidden="true" /> {words}</span> : null;
  async function press() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch('/api/thanks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: coopId, updateId: postId, thanked: !now.you }),
      });
      const v = (await r.json()) as { count: number; you: boolean; error?: string };
      if (!r.ok) throw new Error(v.error);
      setNow(v);
    } catch (e) {
      setMessage((e as Error).message || 'Not saved. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button type="button" variant="outline" aria-pressed={now.you} disabled={busy} onClick={press}>
        <Heart size={16} aria-hidden="true" fill={now.you ? 'currentColor' : 'none'} /> {now.you ? 'Thanked' : 'Say thanks'}
        {now.count > 0 && <span aria-label={words}>· {now.count}</span>}
      </Button>
      {message && <span role="alert" className="form-error">{message}</span>}
    </>
  );
}
