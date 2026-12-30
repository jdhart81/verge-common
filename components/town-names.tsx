'use client';
// The names of towns under a box as a person types (AN1 in docs/FRONT_DOOR.md). Without an answer the box works as it is.
import { useEffect, useState } from 'react';

export function TownNames({ id, typed }: { id: string; typed: string }) {
  const [names, setNames] = useState<string[]>([]), text = typed.trim();
  useEffect(() => {
    if (text.length < 2) return;
    let old = false;
    const timer = setTimeout(() => void fetch(`/api/valley/places?q=${encodeURIComponent(text)}`).then((r) => (r.ok ? r.json() : { towns: [] })).then((v) => { if (!old) setNames((v as { towns: { label: string }[] }).towns.map((t) => t.label)); }).catch(() => {}), 200);
    return () => { old = true; clearTimeout(timer); };
  }, [text]);
  return <datalist id={id}>{names.map((name) => <option key={name} value={name}>{name}</option>)}</datalist>;
}
