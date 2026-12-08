'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { earlierTurns, uncheckedLine } from '@/lib/pro-extras.mjs';

export type GuideStatus = {
  label: string;
  note: string;
  consentText: string;
  agreed: boolean;
  used: number;
  perMonth: number;
  questionMax: number;
};
type Turn = { q: string; a: string; unchecked: string[]; withheld: boolean };

// The AI design guide for one kept plan (self-hosted/guide.mjs, GD1-GD10). Everything it shows
// about itself (label, note, consent text) is the server's own wording.
export function DesignGuide({
  coopId,
  designId,
  status,
}: {
  coopId: string;
  designId: string;
  status: GuideStatus;
}) {
  const [agreed, setAgreed] = useState(status.agreed);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [used, setUsed] = useState(status.used);

  async function post(path: string, payload: Record<string, unknown>) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await response.json()) as Record<string, unknown>;
    if (!response.ok)
      throw new Error(
        typeof body.error === 'string' ? body.error : 'The guide did not answer.',
      );
    return body;
  }
  async function consent(agree: boolean) {
    setBusy(true);
    setError('');
    try {
      const body = await post('/pro/guide/consent', { agree });
      setAgreed(body.agreed === true);
      if (!agree) setTurns([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = await post('/pro/guide', {
        coopId,
        designId,
        question: q,
        earlier: earlierTurns(turns),
      });
      setTurns((list) => [
        ...list,
        {
          q,
          a: typeof body.answer === 'string' ? body.answer : '',
          unchecked: Array.isArray(body.unchecked) ? body.unchecked.map(String) : [],
          withheld: body.withheld === true,
        },
      ]);
      if (typeof body.used === 'number') setUsed(body.used);
      setQuestion('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="design-guide" data-design-guide={designId}>
      <p className="design-guide-label">
        <strong>{status.label}</strong>
      </p>
      <p className="small">{status.note}</p>
      {!agreed ? (
        <>
          <p className="small" data-guide-consent>
            {status.consentText}
          </p>
          <Button type="button" disabled={busy} onClick={() => void consent(true)}>
            I agree, open the AI guide
          </Button>
        </>
      ) : (
        <>
          {turns.map((turn, index) => (
            <div className="design-guide-turn" key={index}>
              <p className="design-guide-q">{turn.q}</p>
              <p className="design-guide-a" data-guide-answer>
                <span className="plan-label">{status.label}</span> {turn.a}
              </p>
              {uncheckedLine(turn.unchecked) && (
                <p className="notice" data-guide-unchecked>
                  {uncheckedLine(turn.unchecked)}
                </p>
              )}
            </div>
          ))}
          <label className="design-guide-ask">
            Ask about this plan
            <textarea
              value={question}
              maxLength={status.questionMax}
              rows={3}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </label>
          <div className="crew-chips">
            <Button
              type="button"
              disabled={busy || !question.trim()}
              onClick={() => void ask()}
            >
              {busy ? 'The guide is answering…' : 'Ask the AI guide'}
            </Button>
            <button
              type="button"
              className="crew-link"
              disabled={busy}
              onClick={() => void consent(false)}
            >
              Stop using the guide
            </button>
          </div>
          <p className="small">
            {used} of {status.perMonth} questions asked this month. Questions
            and answers are not kept.
          </p>
        </>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
