import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { formatWhen } from '../format';
import { t } from '../i18n';
import type { IncompleteAnalysis } from '../types';
import { expiredMediaLabel } from './RecordingPlayer';

/**
 * Issue #11: calls the analysis could not finish. Each says what is unchecked and what still ran,
 * and offers to run the analysis again. Deliberately without an urgency badge: a failure on our side
 * is not a finding about the resident.
 *
 * `null` means still loading and shows nothing: most residents have no such call, so a held slot in
 * every resident card would close again under the reader.
 */
export function IncompleteAnalysisList({ items, showResident = true }: { items: IncompleteAnalysis[] | null; showResident?: boolean }) {
  const { token } = useAuth();
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const request = async (item: IncompleteAnalysis, key: string) => {
    setBusy(key);
    setErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      await api(`/api/residents/${item.residentId}/calls/${item.callId}/reanalysis`, await token(), { method: 'POST' });
      setRequested((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      setErrors((prev) => ({ ...prev, [key]: err instanceof Error ? err.message : t('Could not ask for this call to be analyzed again', 'この通話の再解析を依頼できませんでした') }));
    } finally {
      setBusy(null);
    }
  };

  if (!items?.length) return null;
  return (
    <ul className="gaps" aria-label={t('Calls that could not be fully checked', '確認しきれなかった通話')}>
      {items.map((item) => {
        const key = `${item.residentId}/${item.callId}`;
        const pending = item.reanalysisRequested || requested[key];
        return (
          <li key={key}>
            <p className="row">
              <span className="badge unchecked">{t('Not fully checked', '確認未完了')}</span>
              {showResident && <strong>{item.residentName}</strong>}
              <span className="meta">
                {t('Call on', '通話')} {formatWhen(item.startedAt)} · {item.reasons.join(t(', ', '、'))}
              </span>
            </p>
            <p>{item.notChecked}</p>
            <p className="meta">{item.checked}</p>
            {item.mediaExpired ? <p className="meta">{expiredMediaLabel()}</p> : pending ? (
              <p className="meta" role="status">{t('Asked to analyze again. The result usually appears within about 10 minutes.', '再解析を依頼しました。通常 10 分ほどで結果が表示されます。')}</p>
            ) : (
              <button className="ghost" type="button" disabled={busy !== null} onClick={() => void request(item, key)}>
                {busy === key ? t('Asking…', '依頼中…') : t('Analyze again', '再解析する')}
              </button>
            )}
            {errors[key] && <p className="error" role="alert">{errors[key]}</p>}
          </li>
        );
      })}
    </ul>
  );
}
