'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { listenForFile } from '@/lib/file-arrival.mjs';
import { WAITING_MAX, dropWaiting, keepWaiting } from '@/lib/waiting-file.mjs';

type Arrived = { name: string; text: string; from: string };

/** Takes a corridor map handed over by the tool that opened this page, and holds it for the woodland editor. */
export function FileArrival() {
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [kept, setKept] = useState('');
  const [problem, setProblem] = useState('');
  const box = useRef<HTMLElement>(null);
  useEffect(
    () =>
      listenForFile({
        maxBytes: WAITING_MAX,
        onFile: (file: Partial<Arrived> & { problem?: string }) => {
          setKept('');
          setProblem(file.problem ?? '');
          setArrived(file.problem ? null : (file as Arrived));
        },
      }),
    [],
  );
  useEffect(() => {
    if (arrived) box.current?.scrollIntoView({ block: 'center' });
  }, [arrived]);
  if (!arrived && !kept && !problem) return null;
  return (
    <aside className="notice" aria-live="polite" ref={box} data-file-arrival>
      {problem && <p>{problem}</p>}
      {arrived && (
        <>
          <p style={{ overflowWrap: 'anywhere' }}>
            <strong>{arrived.name}</strong> arrived from {arrived.from}. Use it
            in a woodland project? It waits in this tab for up to an hour and is
            not sent to VergeCommon until you save it there.
          </p>
          <div className="actions">
            <button
              type="button"
              className="button primary"
              onClick={() => {
                if (keepWaiting(arrived)) setKept(arrived.name);
                else
                  setProblem(
                    'This browser would not hold the file. Save it on your device and upload it in the woodland editor instead.',
                  );
                setArrived(null);
              }}
            >
              Use it
            </button>
            <button
              type="button"
              className="button outline-button"
              onClick={() => {
                dropWaiting();
                setArrived(null);
              }}
            >
              No, leave it
            </button>
          </div>
        </>
      )}
      {kept && (
        <>
          <p style={{ overflowWrap: 'anywhere' }}>
            <strong>{kept}</strong> is waiting. Open your co-op in this tab, go
            to its woodland project and open Map tools. If you sign in by email
            link, the link opens another tab and the file has to be sent again.
          </p>
          <div className="actions">
            <Link className="button primary" href="/workspace/">
              Open my co-op
            </Link>
          </div>
        </>
      )}
    </aside>
  );
}
