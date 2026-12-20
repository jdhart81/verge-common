'use client';

// Member-pool shares drafted from the corridor each member's land carries (EA1 to EA6,
// lib/corridor-shares.mjs). It only works out a draft and hands it to the charter form.
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  CORRIDOR_SHARE_NOTE,
  corridorShareBasis,
  corridorShareDraft,
} from '@/lib/corridor-shares.mjs';

export type ShareDraft = {
  title: string;
  text: string;
  percents: Record<string, number>;
};
type Draft = {
  status: 'ok' | 'none';
  reason?: string;
  totalHa: number;
  members: {
    id: string;
    name: string;
    keptHa: number;
    woodlots: number;
    shareBps: number;
  }[];
  uncommitted: { parcel: string; name: string; keptHa: number }[];
  unowned: { parcel: string; name: string; keptHa: number }[];
};

export function CorridorShareDraft({
  coopId,
  projects,
  parcels,
  members,
  disabled,
  onUse,
}: {
  coopId: string;
  projects: { id: string; name: string }[];
  parcels: { id: string; name?: string }[];
  members: { id: string; name: string; status: string }[];
  disabled: boolean;
  onUse: (draft: ShareDraft) => void;
}) {
  const id = useId();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<{
    draft: Draft;
    layers: string;
    project: string;
  } | null>(null);
  if (!projects.length) return null;
  const work = async () => {
    setBusy(true);
    setError('');
    setDraft(null);
    try {
      const response = await fetch('/api/woodland-analysis', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: coopId, projectId, kind: 'shares' }),
        signal: AbortSignal.timeout(35000),
      });
      const data: {
        analysis?: {
          layersVersionId: string;
          result: {
            status: string;
            reasons?: string[];
            parcels?: {
              parcel: string;
              consent: string;
              keptM2: number;
              member: string | null;
            }[];
          };
        };
        error?: string;
      } = await response.json();
      if (!response.ok || !data.analysis)
        throw new Error(data.error || 'The shares could not be worked out.');
      if (data.analysis.result.status !== 'ok')
        throw new Error(
          data.analysis.result.reasons?.join(' ') ||
            'The shares could not be worked out.',
        );
      setDraft({
        draft: corridorShareDraft(
          data.analysis.result.parcels ?? [],
          parcels,
          members,
        ) as Draft,
        layers: data.analysis.layersVersionId,
        project: projects.find((p) => p.id === projectId)?.name ?? '',
      });
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'TimeoutError'
          ? 'That took too long. Try again shortly.'
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setBusy(false);
    }
  };
  const d = draft?.draft;
  return (
    <section className="network-card mb-4" data-corridor-shares>
      <h3>Draft shares from the corridor each member carries</h3>
      <p className="small">{CORRIDOR_SHARE_NOTE}</p>
      <label htmlFor={`${id}-project`}>
        <span>Woodland project</span>
        <NativeSelect
          id={`${id}-project`}
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setDraft(null);
          }}
        >
          {projects.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      <div className="toolbar">
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy || !projectId}
          data-corridor-shares-work
          onClick={() => void work()}
        >
          {busy ? 'Working it out…' : 'Work out the shares'}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {d && d.status === 'none' && <p data-corridor-shares-none>{d.reason}</p>}
      {d && d.status === 'ok' && draft && (
        <div data-corridor-shares-draft>
          <table>
            <caption>
              Hectares of protected corridor and core area each member
              carries on consented woodlots, and the share of the member pool
              that gives. Total {d.totalHa.toFixed(2)} ha.
            </caption>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Hectares</th>
                <th scope="col">Lots</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {d.members.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.name}</th>
                  <td>{m.keptHa.toFixed(2)}</td>
                  <td>{m.woodlots}</td>
                  <td>{(m.shareBps / 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!!d.uncommitted.length && (
            <p className="small">
              Not counted, because there is no current reviewed consent:{' '}
              {d.uncommitted
                .map((u) => `${u.name} (${u.keptHa.toFixed(2)} ha)`)
                .join(', ')}
              .
            </p>
          )}
          {!!d.unowned.length && (
            <p className="small">
              Not counted, because the woodlot was recorded by someone who is
              not an active member:{' '}
              {d.unowned
                .map((u) => `${u.name} (${u.keptHa.toFixed(2)} ha)`)
                .join(', ')}
              .
            </p>
          )}
          <Button
            type="button"
            disabled={disabled}
            data-corridor-shares-use
            onClick={() =>
              onUse({
                title: `Corridor shares for ${draft.project}`,
                text: corridorShareBasis(d, {
                  projectName: draft.project,
                  layersVersionId: draft.layers,
                  day: new Date().toISOString().slice(0, 10),
                }) as string,
                percents: Object.fromEntries(
                  d.members.map((m) => [m.id, m.shareBps / 100]),
                ),
              })
            }
          >
            Put these in the proposal below
          </Button>
        </div>
      )}
    </section>
  );
}
