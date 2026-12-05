import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '../account';
import { api } from '../api';
import { useAuth } from '../auth';
import { LoadError, Loading } from '../components/States';
import { TeamNav } from '../components/TeamNav';
import { formatWhen } from '../format';
import { t } from '../i18n';
import { actorName, atLeast, describeAudit, type AuditEntry } from '../orgs';
import { useDocumentTitle } from '../title';

type Page = { entries: AuditEntry[]; next: string | null };

/** Who did what in this organization, newest first. For admins: it names people and residents. */
export function ActivityPage() {
  useDocumentTitle(t('Activity', '操作履歴'));
  const { token } = useAuth();
  const { current } = useAccount();
  const allowed = atLeast(current?.role, 'admin');
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (before?: string) => {
      setBusy(true);
      try {
        const page = await api<Page>(`/api/organization/audit?limit=50${before ? `&before=${encodeURIComponent(before)}` : ''}`, await token());
        setEntries((prev) => (before && prev ? [...prev, ...page.entries] : page.entries));
        setNext(page.next);
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : t('Could not load the activity', '操作履歴を読み込めませんでした'));
      } finally {
        setBusy(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  return (
    <div className="stack page">
      <header className="page-header">
        <div>
          <h1>{t('Activity', '操作履歴')}</h1>
          <p className="meta">{t(
            `Changes to members, settings, patients and cases in ${current?.orgName ?? 'this organization'}.`,
            `${current?.orgName ?? 'この事業所'}でのメンバー・設定・利用者・ケースの変更履歴です。`,
          )}</p>
        </div>
      </header>
      <TeamNav />
      {!allowed && <p className="card">{t('Only admins can see the activity log.', '操作履歴は管理者のみ閲覧できます。')}</p>}
      {allowed && error && <LoadError message={error} onRetry={() => void load()} />}
      {allowed && !entries && !error && <Loading label={t('Loading activity…', '操作履歴を読み込み中…')} />}
      {entries && (
        <section className="card stack" aria-label={t('Activity', '操作履歴')}>
          {entries.length === 0 ? (
            <p className="meta">{t('Nothing yet.', 'まだ履歴はありません。')}</p>
          ) : (
            <ol className="activity-list">
              {entries.map((e) => (
                <li key={e.id}>
                  <span>{describeAudit(e)}</span>
                  <span className="meta">{actorName(e.actor)} · {formatWhen(e.at)}</span>
                </li>
              ))}
            </ol>
          )}
          {next && (
            <p>
              <button type="button" className="ghost" disabled={busy} onClick={() => void load(next)}>{busy ? t('Loading…', '読み込み中…') : t('Show older', 'さらに表示')}</button>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
