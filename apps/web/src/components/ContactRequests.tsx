import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { api, getActiveOrg } from '../api';
import { useAuth } from '../auth';
import { formatWhen } from '../format';
import { t } from '../i18n';
import type { ContactRequest } from '../types';
import { LoadError } from './States';

const lastShown = new Map<string, ContactRequest[]>();

/**
 * Messages waiting on a person. The resident read a number out over the phone, so one misheard
 * digit would send their name to a stranger; either their care staff or their own family reads it
 * back against what they know and decides. Nothing shows here when there is nothing waiting.
 *
 * Nothing shows while the first load runs either: the box is usually empty, so holding a slot for it
 * would leave a gap that closes under the reader. A return visit starts from the last list this
 * person was shown, so the box is already in place instead of arriving above the page. A check that
 * fails takes one line, because a missed request is a resident left waiting.
 */
export function ContactRequests() {
  const { token, user } = useAuth();
  // Family decide as family, staff for the organization they are working in.
  const base = useLocation().pathname.startsWith('/family') ? '/api/family/contact-requests' : '/api/contact-requests';
  const uid = `${base}:${getActiveOrg() ?? ''}:${user?.uid ?? ''}`;
  const [loaded, setLoaded] = useState<{ uid: string; requests: ContactRequest[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [loadError, setLoadError] = useState('');
  const requests = (loaded?.uid === uid ? loaded.requests : lastShown.get(uid)) ?? [];

  const load = useCallback(async () => {
    const data = await api<{ requests: ContactRequest[] }>(base, await token());
    lastShown.set(uid, data.requests);
    setLoaded({ uid, requests: data.requests });
  }, [token, uid, base]);

  const refresh = useCallback(async () => {
    try {
      await load();
      setLoadError('');
    } catch {
      setLoadError(t('Requests for a phone call could not be checked.', '電話でのご依頼を確認できませんでした。'));
    }
  }, [load]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setBusy(`${id}/${decision}`);
    setError('');
    setDone('');
    try {
      await api(`${base}/${encodeURIComponent(id)}`, await token(), { method: 'POST', body: JSON.stringify({ decision }) });
      setDone(decision === 'approve'
        ? t('Decision saved: send the message.', '「送る」で保存しました。メッセージを送信します。')
        : t('Decision saved: do not send the message.', '「送らない」で保存しました。メッセージは送信しません。'));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not send that decision', '判断を送信できませんでした'));
    } finally {
      setBusy('');
    }
  };

  const failed = loadError ? <LoadError compact message={loadError} onRetry={() => void refresh()} /> : null;

  // The confirmation outlives the last request, so deciding it does not make the answer vanish unread.
  if (!requests.length) return failed ?? (done ? <p className="notice-success" role="status">{done}</p> : null);

  return (
    <div className="stack">
      <h2 className="section-title">{t('Asked for a phone call', '電話でのご依頼')}</h2>
      {failed}
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p className="notice-success" role="status">{done}</p>}
      <div className="tiles tiles-compact">
        {requests.map((r) => (
          <div key={r.id} className="card stack">
            <h3>{r.residentName}</h3>
            <p>
              {t(
                <>Asked us to text <strong>{r.requestedFor}</strong> on <strong>{r.number}</strong>.</>,
                <><strong>{r.requestedFor}</strong>（<strong>{r.number}</strong>）へ SMS を送ってほしいとのご依頼です。</>,
              )}
            </p>
            <p className="meta">{t('Read the number back before you agree to it. Hachi heard it over the phone.', 'Hachi は電話越しに番号を聞き取りました。承認する前に、番号が正しいかご確認ください。')}</p>
            <p className="quote">{r.body}</p>
            <p className="meta">{t(`Asked ${formatWhen(r.requestedAt)}`, `ご依頼日時：${formatWhen(r.requestedAt)}`)}</p>
            <div className="row tile-actions">
              <button type="button" disabled={busy.startsWith(`${r.id}/`)} onClick={() => void decide(r.id, 'approve')}>
                {busy === `${r.id}/approve` ? t('Saving…', '保存中…') : t('Send it', '送る')}
              </button>
              <button type="button" className="ghost" disabled={busy.startsWith(`${r.id}/`)} onClick={() => void decide(r.id, 'reject')}>
                {busy === `${r.id}/reject` ? t('Saving…', '保存中…') : t('Do not send', '送らない')}
              </button>
            </div>
        </div>
      ))}
      </div>
    </div>
  );
}
