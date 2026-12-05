import { useEffect, useState } from 'react';
import { useAccount } from '../account';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { callProgressLine, isUnderWay, type CallProgress } from '../callNow';
import { phoneDisplay } from '../format';
import { t } from '../i18n';

const POLL_MS = 3000;

/**
 * Issue #13: asks Hachi to ring the resident now, through the same path as the daily call, and
 * then follows that call until it ends. `busyCallId` is the call already holding the line, if any,
 * so a page opened mid-call shows that call instead of offering a second one.
 */
export function CallNowButton({ residentId, name, phone, busyCallId }: { residentId: string; name: string; phone: string; busyCallId?: string }) {
  const { token } = useAuth();
  const { current } = useAccount();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [callId, setCallId] = useState<string | undefined>(busyCallId);
  const [progress, setProgress] = useState<CallProgress | null>(null);

  useEffect(() => {
    if (!callId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const p = await api<CallProgress>(`/api/residents/${residentId}/calls/${callId}`, await token());
        if (stop) return;
        setProgress(p);
        if (isUnderWay(p.status)) timer = setTimeout(() => void poll(), POLL_MS);
      } catch {
        // A missed poll is not worth an error on screen; the next one will tell.
        if (!stop) timer = setTimeout(() => void poll(), POLL_MS);
      }
    };
    void poll();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [callId, residentId, token]);

  const call = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api<{ callId: string }>(`/api/residents/${residentId}/calls`, await token(), { method: 'POST' });
      setProgress(null);
      setCallId(res.callId);
      setConfirming(false);
    } catch (err) {
      // Somebody else got there first: follow their call rather than report an error.
      const other = err instanceof ApiError && err.status === 409 ? (err.body as { callId?: string } | null)?.callId : undefined;
      if (other) {
        setCallId(other);
        setConfirming(false);
      } else {
        setError(err instanceof Error ? err.message : t('Could not ask Hachi to call', 'Hachi に電話を依頼できませんでした'));
      }
    } finally {
      setBusy(false);
    }
  };

  const underWay = progress ? isUnderWay(progress.status) : !!callId;
  if (current && !current.verified && !callId) {
    return <p className="meta call-now">{t('Calling from here starts once Hachi has verified your organization.', 'Hachi による事業所の確認が済むと、ここから電話をかけられるようになります。')}</p>;
  }
  return (
    <div className="stack call-now">
      {progress && (
        <p className={underWay ? '' : 'meta'} role="status">
          {callProgressLine(progress, name)}
        </p>
      )}
      {!underWay && !confirming && (
        <p>
          <button className="ghost" type="button" onClick={() => { setError(''); setConfirming(true); }}>{t('Call now', '今すぐ電話')}</button>
        </p>
      )}
      {!underWay && confirming && (
        <div className="stack confirm notice">
          <p>
            {t(
              <>Call {name} on {phoneDisplay(phone)} now? Hachi will say the care team asked it to call. The call is recorded and checked like the daily call.</>,
              <>今すぐ {name} さん（{phoneDisplay(phone)}）に電話しますか？Hachi はケアチームの依頼で電話したと伝えます。通話は毎日の電話と同じように録音・確認されます。</>,
            )}
          </p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void call()}>{busy ? t('Asking…', '依頼中…') : t(`Call ${name} now`, `${name} さんに今すぐ電話`)}</button>
            <button className="ghost" type="button" disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel', 'キャンセル')}</button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
