'use client';
// A printed card or notice (lib/print-card.mjs, PC1-PC4). The sheet exists only while the
// print dialog is open; nothing is sent anywhere.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { scanCode } from '@/lib/print-card.mjs';

export type Card = {
  kind: string;
  title: string;
  region?: string;
  lines: string[];
  url: string;
  words: string;
  ask: string;
  foot: string;
};

export function PrintCard({
  card,
  label,
  variant = 'outline',
}: {
  card: Card | null;
  label: string;
  variant?: 'outline' | 'default';
}) {
  const [sheet, setSheet] = useState<{ card: Card; svg: string } | null>(null);
  const [said, setSaid] = useState('');
  const printed = useRef<object | null>(null);
  useEffect(() => {
    // one print dialog per sheet, however often the page around it draws again
    if (!sheet || printed.current === sheet) return;
    printed.current = sheet;
    document.body.classList.add('is-printing');
    const done = () => {
      document.body.classList.remove('is-printing');
      setSheet(null);
    };
    window.addEventListener('afterprint', done, { once: true });
    window.setTimeout(() => window.print(), 50);
    return () => window.removeEventListener('afterprint', done);
  }, [sheet]);
  if (!card) return null;
  return (
    <>
      <Button
        type="button"
        variant={variant}
        onClick={async () => {
          setSaid('');
          try {
            setSheet({ card, svg: (await scanCode(card.url)) as string });
          } catch {
            setSaid('The scan code could not be made. Copy the link instead.');
          }
        }}
      >
        {label}
      </Button>
      {said && <output className="small">{said}</output>}
      {sheet &&
        createPortal(
          <article className={`print-sheet is-${sheet.card.kind}`} data-print-sheet>
            <h1>{sheet.card.title}</h1>
            {sheet.card.region && <p className="print-region">{sheet.card.region}</p>}
            {sheet.card.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="print-ask">{sheet.card.ask}</p>
            <div className="print-code">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data image made in the browser */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`}
                alt={`Scan code for ${sheet.card.words}`}
              />
            </div>
            <p className="print-link">{sheet.card.words}</p>
            <p className="print-foot">{sheet.card.foot}</p>
          </article>,
          document.body,
        )}
    </>
  );
}
