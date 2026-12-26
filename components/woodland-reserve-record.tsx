'use client';

// The reserve record: a yearly reading of how much kept ground works as one piece
// (RR1 to RR7, lib/reserve-record.mjs).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  RESERVE_NOTE,
  canonicalJson,
  reserveExportBody,
  reserveStanding,
  reserveWords,
} from '@/lib/reserve-record.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
export type ReserveReading = {
  id: string;
  projectId: string;
  year: number;
  at: number;
  engine?: string;
  layersVersionId?: string;
  areaHa: number;
  connectedHa: number;
  pieces: number;
  groups: number;
  coresAloneHa?: number;
  coresAloneConnectedHa?: number;
};

export function WoodlandReserveRecord({
  projectId,
  coopName,
  projectName,
  readings,
  steward,
  reviewed,
  disabled,
  mutate,
}: {
  projectId: string;
  coopName: string;
  projectName: string;
  /** This project's readings. */
  readings: ReserveReading[];
  steward: boolean;
  /** Whether the project has reviewed layers to read. */
  reviewed: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  const rows = [...readings].sort((a, b) => a.year - b.year);
  const standing = reserveStanding(rows) as {
    readings: number;
    heldHa?: number | null;
    onRecordHa?: number;
  };
  const thisYear = new Date().getUTCFullYear();
  const done = rows.some((r) => r.year === thisYear);
  if (!rows.length && !(steward && reviewed)) return null;
  const record = async () => {
    setBusy(true);
    try {
      const ok = await mutate('record_reserve_reading', { projectId });
      if (ok) setWords(`The ${thisYear} reading is recorded.`);
    } catch (e) {
      setWords(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  // RR8: the record as one file, with a checksum of its own contents.
  const download = async () => {
    const body = reserveExportBody({
      coop: coopName,
      project: projectName,
      readings: rows,
      exportedAt: new Date().getTime(),
    });
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(canonicalJson(body)),
    );
    const sha256 = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ...body, sha256 }, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `reserve-record-${rows.at(-1)?.year ?? thisYear}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section
      className="network-card mt-4"
      data-reserve-record
      data-readings={rows.length}
      data-held-ha={standing.heldHa ?? ''}
      data-on-record-ha={standing.onRecordHa ?? ''}
    >
      <h3>The reserve record</h3>
      <p className="muted small">
        Once a year a steward records how much of the kept ground works as
        one piece. The reading is taken from the reviewed layers by the same
        measure each time, and once recorded it stands.
      </p>
      <p data-reserve-words>{reserveWords(standing)}</p>
      {rows.length > 0 && (
        // A focusable labelled region lets keyboard users scroll a wide table (WCAG 2.1.1).
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <section className="spine-table-scroll" aria-label="Yearly readings of the kept ground" tabIndex={0}>
          <table className="spine-table">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Kept ground</th>
                <th scope="col">Works like</th>
                <th scope="col">Pieces</th>
                <th scope="col">Core areas alone work like</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.year}</th>
                  <td>{r.areaHa.toFixed(1)} ha</td>
                  <td>{r.connectedHa.toFixed(1)} ha</td>
                  <td>{r.pieces}</td>
                  <td>
                    {r.coresAloneConnectedHa == null
                      ? 'no core area'
                      : `${r.coresAloneConnectedHa.toFixed(1)} ha`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {steward && reviewed && !done && (
        <p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled || busy}
            onClick={() => void record()}
          >
            {busy ? 'Reading the kept ground…' : `Record the ${thisYear} reading`}
          </Button>
        </p>
      )}
      {steward && rows.length > 0 && (
        <p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-reserve-download
            onClick={() => void download()}
          >
            Download this record
          </Button>{' '}
          <span className="muted small">
            One file with the readings and a checksum, to show a funder or a
            reviewer. It holds no woodlot, member or map line.
          </span>
        </p>
      )}
      {words && (
        <output className="small block">
          {words}
        </output>
      )}
      <p className="small">{RESERVE_NOTE}</p>
    </section>
  );
}
