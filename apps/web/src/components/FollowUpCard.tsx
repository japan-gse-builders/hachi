import { useId, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { formatWhen } from '../format';
import { answerStartMs, awaitsApproval, followUpFailure, MAX_FOLLOW_UP_TOPICS, togglePick } from '../followUp';
import type { CaseDetail, FollowUpItem } from '../types';
import { expiredMediaLabel, isMediaExpired, RecordingPlayer } from './RecordingPlayer';
import '../styles/followup.css';

type Props = {
  caseId: string;
  residentId: string;
  followUps: FollowUpItem[];
  options: { id: string; label: string }[];
  state: NonNullable<CaseDetail['followUpState']>;
  /** Reloads the case, which is where the new state comes from. */
  onChanged: () => Promise<void>;
};

const WHY_NOT: Partial<Record<Props['state'], string>> = {
  open: 'Settle or discard the question above to ask a new one.',
  closed: 'This case is closed, so no new question can be asked.',
  emergency: 'Not available for an emergency case. Contact the patient directly.',
  disabled: 'Drafting questions is not available on this server.',
};

/**
 * F03, staff only: choose what Hachi should check on the patient's next scheduled call, read the
 * question Gemini drafted, approve that exact wording, and see the answer once it has been asked.
 * Nothing is asked until a person has approved it.
 */
export function FollowUpCard({ caseId, residentId, followUps, options, state, onChanged }: Props) {
  const { token } = useAuth();
  const legendId = useId();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const base = `/api/cases/${encodeURIComponent(caseId)}/follow-ups`;
  const run = async (key: string, path: string, body?: unknown) => {
    setBusy(key);
    setError('');
    try {
      await api(`${base}${path}?locale=en`, await token(), { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });
      if (key === 'draft') setPicked([]);
    } catch (err) {
      setError(followUpFailure(err));
    }
    // Success or not, show what is there now: a conflict means the page was out of date. Failing to
    // reload is not a failure of the action, so it is not reported as one.
    try {
      await onChanged();
    } catch {
      // The next action or a refresh of the page will show it.
    }
    setBusy('');
  };

  return (
    <div className="stack follow-up">
      <p className="meta">
        Choose what Hachi should check on the next scheduled call. Gemini drafts one question, you approve the exact wording, and Hachi asks it once.
        The answer, in the patient’s own words, is added here. If it is not answered, it stays marked 未確認 (not confirmed).
      </p>

      {state === 'available' && (
        <fieldset className="follow-up-topics" aria-labelledby={legendId} disabled={busy !== ''}>
          <legend id={legendId}>What should Hachi check? Choose up to {MAX_FOLLOW_UP_TOPICS}.</legend>
          {options.map((o) => {
            const on = picked.includes(o.id);
            return (
              <label key={o.id} className="follow-up-topic">
                <input type="checkbox" checked={on} disabled={!on && picked.length >= MAX_FOLLOW_UP_TOPICS} onChange={() => setPicked((p) => togglePick(p, o.id))} />
                <span>{o.label}</span>
              </label>
            );
          })}
          <div className="row">
            <button type="button" disabled={picked.length === 0 || busy !== ''} onClick={() => void run('draft', '', { topics: picked })}>
              {busy === 'draft' ? 'Drafting…' : 'Draft a question'}
            </button>
          </div>
        </fieldset>
      )}
      {state !== 'available' && WHY_NOT[state] && (followUps.length > 0 || state === 'disabled') && <p className="meta">{WHY_NOT[state]}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {followUps.length > 0 && (
        <ul className="follow-up-list">
          {followUps.map((f) => (
            <li key={f.id} className={`follow-up-item follow-up-${f.status}`}>
              <FollowUpEntry residentId={residentId} f={f} busy={busy} run={run} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FollowUpEntry({ residentId, f, busy, run }: { residentId: string; f: FollowUpItem; busy: string; run: (key: string, path: string, body?: unknown) => Promise<void> }) {
  const working = busy !== '';
  const r = f.result;
  return (
    <div className="stack stack-s">
      <p>
        <strong>{f.statusLabel}</strong>{' '}
        <span className="meta">
          {f.topics.map((t) => t.label).join(' · ')} · drafted {formatWhen(f.createdAt)} JST by {f.createdBy}
        </span>
      </p>
      <blockquote className="quote">
        <p className="meta">Hachi will say</p>
        <p>“{f.question}”</p>
      </blockquote>
      {f.summary && <p className="meta">What it is for: {f.summary}</p>}

      {f.status === 'proposed' && (
        <div className="row">
          <button type="button" disabled={working} onClick={() => void run(`approve-${f.id}`, `/${f.id}/approve`, { question: f.question })}>
            {busy === `approve-${f.id}` ? 'Approving…' : 'Approve this wording'}
          </button>
          <button className="ghost" type="button" disabled={working} onClick={() => void run(`again-${f.id}`, `/${f.id}/regenerate`)}>
            {busy === `again-${f.id}` ? 'Drafting…' : 'Draft another'}
          </button>
          <button className="ghost" type="button" disabled={working} onClick={() => void run(`discard-${f.id}`, `/${f.id}/discard`)}>Discard</button>
        </div>
      )}

      {f.status === 'approved' && (
        <>
          <p className="meta">
            Approved by {f.approvedBy}{f.approvedAt ? ` · ${formatWhen(f.approvedAt)} JST` : ''}. Hachi asks it once on the next scheduled call
            ({f.attemptsLeft === 1 ? 'one more call' : `up to ${f.attemptsLeft} calls`} if it is not reached).
          </p>
          <div className="row">
            <button className="ghost" type="button" disabled={working} onClick={() => void run(`discard-${f.id}`, `/${f.id}/discard`)}>Discard</button>
          </div>
        </>
      )}

      {f.status === 'asked' && (
        <>
          <p className="meta" role="status">
            Hachi put this question{f.askedAt ? ` on the call of ${formatWhen(f.askedAt)} JST` : ''}. The answer appears here once that call has been reviewed.
            {f.discardable && ' That has taken over a day, so it looks like the review missed it; you can discard it to ask something new.'}
          </p>
          {f.discardable && (
            <div className="row">
              <button className="ghost" type="button" disabled={working} onClick={() => void run(`discard-${f.id}`, `/${f.id}/discard`)}>Discard</button>
            </div>
          )}
        </>
      )}

      {r && (
        <div className="quote follow-up-result" role="status">
          <p className="meta">{r.outcome === 'answered' ? 'Answer' : 'Not confirmed (未確認)'}{r.callAt ? ` · call of ${formatWhen(r.callAt)} JST` : ''}</p>
          <p>{r.text}</p>
          {r.quote && <p className="line-clamp">“{r.quote}”</p>}
          {r.media.expired || isMediaExpired(r.media, new Date()) ? (
            r.callId && <p className="meta">{expiredMediaLabel()}</p>
          ) : (
            r.recordingAvailable && r.callId && <RecordingPlayer residentId={residentId} callId={r.callId} startMs={answerStartMs(r.startMs)} />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The case page's section for this card. Open by default only while a drafted question waits for
 * approval; after that it stays as the person left it, so confirming an approval does not fold the
 * page away from under them.
 */
export function FollowUpSection({ detail, onChanged }: { detail: CaseDetail; onChanged: () => Promise<void> }) {
  const [opened, setOpened] = useState<boolean | null>(null);
  const followUps = detail.followUps ?? [];
  if (followUps.length === 0 && detail.followUpState !== 'available') return null;
  const waiting = awaitsApproval(followUps);
  return (
    <details className="disclosure case-section" open={opened ?? waiting} onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary>Check on the next call{waiting && <span className="disclosure-peek">Needs your approval</span>}</summary>
      <div className="disclosure-body">
        <FollowUpCard caseId={detail.case.id} residentId={detail.resident.id} followUps={followUps} options={detail.followUpOptions ?? []} state={detail.followUpState ?? 'disabled'} onChanged={onChanged} />
      </div>
    </details>
  );
}
