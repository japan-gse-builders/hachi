import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { getLang, t } from '../i18n';
import { callTimeZoneLabel } from '../schedule';
import { hasCallConsent } from '../privacy';
import type { Resident } from '../types';

export function DailyCallSchedule({ resident, canEdit, token, onSaved }: {
  resident: Resident;
  canEdit: boolean;
  token: () => Promise<string>;
  onSaved: (resident: Resident) => void;
}) {
  const [time, setTime] = useState(resident.callTime);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setTime(resident.callTime); }, [resident.id, resident.callTime]);
  const zone = callTimeZoneLabel(resident.timeZone);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || busy || time === resident.callTime) return;
    setBusy(true); setError(''); setSaved(false);
    try {
      const updated = await api<Resident>(`/api/residents/${encodeURIComponent(resident.id)}`, await token(), {
        method: 'PATCH', body: JSON.stringify({ callTime: time }),
      });
      onSaved(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save the call time. Please try again.', '電話の時刻を保存できませんでした。もう一度お試しください。'));
    } finally { setBusy(false); }
  };
  return (
    <section id="daily-call-schedule" className="card stack daily-call-schedule" aria-labelledby="schedule-heading">
      <h2 id="schedule-heading">{t('Daily call schedule', '毎日の電話の時刻')}</h2>
      <p className="meta">{getLang() === 'ja'
        ? `${resident.preferredName || resident.name} への毎日の電話の時刻${canEdit ? 'を選んでください' : 'です'}。時刻は利用者ごとに設定します。`
        : <>{canEdit ? 'Choose a daily check-in time for' : 'Daily check-in time for'} {resident.preferredName || resident.name}. Each patient has their own schedule.</>}</p>
      {canEdit ? (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <label htmlFor="daily-call-time">{t('Call every day at', '毎日の電話の時刻')}
            <input id="daily-call-time" name="callTime" type="time" step={60} required value={time} disabled={busy}
              aria-describedby="schedule-time-zone" onChange={(e) => { setTime(e.target.value); setError(''); setSaved(false); }} />
          </label>
          <p id="schedule-time-zone" className="hint">{zone}</p>
          <div className="row">
            <button type="submit" disabled={busy || !time || time === resident.callTime}>{busy ? t('Saving…', '保存中…') : t('Save call time', '時刻を保存')}</button>
            {time !== resident.callTime && <button type="button" className="ghost" disabled={busy}
              onClick={() => { setTime(resident.callTime); setError(''); }}>{t('Cancel', 'キャンセル')}</button>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {saved && <p className="notice-success" role="status">{t('Call time saved.', '電話の時刻を保存しました。')}</p>}
        </form>
      ) : (
        <>
          <p className="schedule-time"><strong>{resident.callTime}</strong> <span className="meta">{zone}</span></p>
          <p className="meta">{t('The assigned staff member or an admin can change this schedule.', 'この時刻は担当スタッフか管理者が変更できます。')}</p>
        </>
      )}
      {resident.synthetic && <p className="notice" role="note">{t('This is a demo patient; no real calls are placed.', 'デモ用の利用者のため、実際の電話はかけません。')}</p>}
      {!hasCallConsent(resident.callConsent) && <p className="notice" role="note">{resident.callConsent?.lastWithdrawal
        ? t('Call consent was withdrawn. Calls require new approval.', '電話への同意が撤回されました。電話には改めて同意が必要です。')
        : t('First-use approval is needed before calls can start.', '電話を始めるには、初回利用の同意が必要です。')}</p>}
      {!resident.active && <p className="notice" role="note">{t('Calls are paused. This time will be used when calls resume.', '電話は一時停止中です。再開するとこの時刻で電話します。')}</p>}
    </section>
  );
}
