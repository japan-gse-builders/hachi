import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAccount } from '../account';
import { api } from '../api';
import { useAuth } from '../auth';
import { LoadError, Loading } from '../components/States';
import { TeamNav } from '../components/TeamNav';
import { formatWhen } from '../format';
import { t } from '../i18n';
import { atLeast, planLabel, timeZoneOptions, type OrganizationView } from '../orgs';
import { MAX_CALL_MEDIA_RETENTION_DAYS } from '../privacy';
import { useDocumentTitle } from '../title';

/** The organization itself: its name and time zone, and for admins its plan and how much of it is used. */
export function OrganizationPage() {
  useDocumentTitle(t('Organization', '事業所'));
  const { token } = useAuth();
  const { current, refresh } = useAccount();
  const [org, setOrg] = useState<OrganizationView | null>(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      setOrg(await api<OrganizationView>('/api/organization', await token()));
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('Could not load the organization', '事業所の情報を読み込めませんでした'));
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const saved = async () => {
    await Promise.all([load(), refresh()]);
  };

  return (
    <div className="stack page">
      <header className="page-header">
        <div>
          <h1>{current?.orgName ?? t('Organization', '事業所')}</h1>
          <p className="meta">{t('Settings for the whole organization.', '事業所全体の設定です。')}</p>
        </div>
      </header>
      <TeamNav />
      {loadError && <LoadError message={loadError} onRetry={() => void load()} />}
      {!org && !loadError && <Loading label={t('Loading the organization…', '事業所の情報を読み込み中…')} />}
      {org && (
        <>
          <GeneralSettings org={org} onSaved={saved} />
          <RetentionSettings org={org} onSaved={load} />
          {org.billing && org.usage && <PlanCard org={org as Required<OrganizationView>} onSaved={saved} />}
        </>
      )}
    </div>
  );
}

function RetentionSettings({ org, onSaved }: { org: OrganizationView; onSaved: () => Promise<void> }) {
  const { token } = useAuth();
  const current = org.callMediaRetentionDays ?? null;
  const [days, setDays] = useState(String(current ?? ''));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const canEdit = atLeast(org.role, 'admin');
  const value = Number(days);
  const valid = Number.isInteger(value) && value >= 1 && value <= MAX_CALL_MEDIA_RETENTION_DAYS;
  useEffect(() => { setDays(String(current ?? '')); }, [current]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || busy || !valid || value === current) return;
    if (!confirming && (current === null || value < current)) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await api('/api/organization', await token(), { method: 'PATCH', body: JSON.stringify({ callMediaRetentionDays: value }) });
      setConfirming(false);
      setSaved(true);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save the retention period.', '保存期間を保存できませんでした。'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={(event) => void submit(event)} aria-labelledby="retention-heading">
      <h2 id="retention-heading">{t('Recording and transcript retention', '録音と文字起こしの保存期間')}</h2>
      <p className="meta">{t('The period starts when each call begins. It applies to past and future calls.', '期間は各通話の開始時点から数えます。過去と今後の通話の両方に適用されます。')}</p>
      <p>
        {current === null
          ? t('No automatic retention period is set.', '自動削除までの保存期間は設定されていません。')
          : t(`Current period: ${current} ${current === 1 ? 'day' : 'days'}.`, `現在の保存期間：${current} 日`)}
      </p>
      {canEdit && (
        <>
          <div className="retention-setting">
            <label>{t('Retention period in days', '保存期間（日数）')}
              <input type="number" min={1} max={MAX_CALL_MEDIA_RETENTION_DAYS} step={1} required value={days} disabled={busy}
                onChange={(event) => { setDays(event.target.value); setConfirming(false); setError(''); setSaved(false); }} />
            </label>
          </div>
          <p className="meta">
            {t(
              `To stop automatic deletion, set the longest period, ${MAX_CALL_MEDIA_RETENTION_DAYS} days. Calls whose period already ended stay unavailable.`,
              `自動削除を止めるには、最長の ${MAX_CALL_MEDIA_RETENTION_DAYS} 日に設定してください。すでに期間が過ぎた通話は元に戻りません。`,
            )}
          </p>
          {confirming && (
            <p className="notice" role="status">
              {t('Saving this period can permanently delete recordings and transcripts from past calls.', 'この期間で保存すると、過去の通話の録音と文字起こしが完全に削除されることがあります。')}
            </p>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {saved && <p className="notice-success" role="status">{t('Retention period saved.', '保存期間を保存しました。')}</p>}
          <div className="row">
            <button type="submit" disabled={busy || !valid || value === current}>
              {busy ? t('Saving…', '保存中…') : confirming ? t('Confirm retention period', '保存期間を確定') : t('Save retention period', '保存期間を保存')}
            </button>
            {confirming && <button type="button" className="ghost" disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel', 'キャンセル')}</button>}
          </div>
        </>
      )}
    </form>
  );
}

function GeneralSettings({ org, onSaved }: { org: OrganizationView; onSaved: () => Promise<void> }) {
  const { token } = useAuth();
  const canEdit = atLeast(org.role, 'admin');
  const [name, setName] = useState(org.name);
  const [timeZone, setTimeZone] = useState(org.timeZone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const changed = name.trim() !== org.name || timeZone !== org.timeZone;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const body = { ...(name.trim() !== org.name ? { name: name.trim() } : {}), ...(timeZone !== org.timeZone ? { timeZone } : {}) };
      await api('/api/organization', await token(), { method: 'PATCH', body: JSON.stringify(body) });
      setStatus(t('Saved.', '保存しました。'));
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save', '保存できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  if (!canEdit) {
    return (
      <section className="card stack" aria-labelledby="general-heading">
        <h2 id="general-heading">{t('General', '基本情報')}</h2>
        <dl className="usage">
          <div><dt>{t('Name', '名前')}</dt><dd>{org.name}</dd></div>
          <div><dt>{t('Time zone', 'タイムゾーン')}</dt><dd>{org.timeZone}</dd></div>
        </dl>
        <p className="meta">{t('Only admins can change these.', 'これらは管理者のみ変更できます。')}</p>
      </section>
    );
  }

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="general-heading">
      <h2 id="general-heading">{t('General', '基本情報')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p className="notice-success" role="status">{status}</p>}
      <div className="field-grid">
        <label>
          {t('Name', '名前')}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </label>
        <label>
          {t('Time zone', 'タイムゾーン')}
          <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
            {timeZoneOptions(org.timeZone).map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <p className="meta">{t('The time zone is the default for new patients; patients already registered keep their own.', 'タイムゾーンは新しく登録する利用者の初期値です。登録済みの利用者はそれぞれの設定のままです。')}</p>
      <div className="form-actions">
        <button type="submit" disabled={busy || !changed || !name.trim()}>{busy ? t('Saving…', '保存中…') : t('Save', '保存')}</button>
      </div>
    </form>
  );
}

function PlanCard({ org, onSaved }: { org: Required<OrganizationView>; onSaved: () => Promise<void> }) {
  const { token } = useAuth();
  const isOwner = org.role === 'owner';
  const [email, setEmail] = useState(org.billing.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await api('/api/organization', await token(), { method: 'PATCH', body: JSON.stringify({ billingEmail: email.trim() }) });
      setStatus(t('Saved.', '保存しました。'));
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save', '保存できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  const { limits } = org.billing;
  return (
    <section className="card stack" aria-labelledby="plan-heading">
      <h2 id="plan-heading">{t('Plan and usage', 'プランと利用状況')}</h2>
      <dl className="usage">
        <div><dt>{t('Plan', 'プラン')}</dt><dd>{planLabel(org.billing.plan)}</dd></div>
        <div><dt>{t('Verification', '確認状況')}</dt><dd>{org.verified ? t('Verified', '確認済み') : t('Not yet verified', '未確認')}</dd></div>
        <div><dt>{t('Patients', '利用者')}</dt><dd>{t(`${org.usage.residents} of ${limits.residents}`, `${org.usage.residents} / ${limits.residents} 人`)}</dd></div>
        <div><dt>{t('Staff, with invitations', 'スタッフ（招待中を含む）')}</dt><dd>{t(`${org.usage.members} of ${limits.members}`, `${org.usage.members} / ${limits.members} 人`)}</dd></div>
      </dl>
      <p className="meta">
        {t(
          `Nothing is charged yet. ${org.createdAt ? `Set up ${formatWhen(org.createdAt)}. ` : ''}To raise a limit, contact Hachi.`,
          `現在、料金は発生していません。${org.createdAt ? `${formatWhen(org.createdAt)} に作成。` : ''}上限を引き上げるには Hachi にお問い合わせください。`,
        )}
      </p>
      {isOwner ? (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          {error && <p className="error" role="alert">{error}</p>}
          {status && <p className="notice-success" role="status">{status}</p>}
          <label>
            {t('Billing email', '請求先メールアドレス')}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} spellCheck={false} />
          </label>
          <p className="meta">{t('Where invoices will go once there are any. Only owners can change it.', '請求が発生した際に請求書が届くアドレスです。オーナーのみ変更できます。')}</p>
          <div className="form-actions">
            <button type="submit" disabled={busy || email.trim().toLowerCase() === org.billing.email}>{busy ? t('Saving…', '保存中…') : t('Save billing email', '請求先メールアドレスを保存')}</button>
          </div>
        </form>
      ) : (
        <p className="meta">{t(`Billing email: ${org.billing.email}. Only owners can change it.`, `請求先メールアドレス：${org.billing.email}。オーナーのみ変更できます。`)}</p>
      )}
    </section>
  );
}
