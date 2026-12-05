import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAccount } from '../account';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { readResidentForm, ResidentFields } from '../components/ResidentFields';
import { LoadError, Loading } from '../components/States';
import { getLang, t } from '../i18n';
import { mayEditDetails, ownerName, ownershipOf } from '../ownership';
import { useDocumentTitle } from '../title';
import type { Resident } from '../types';

/** The responsible staff member, or an admin, changing a resident's details and who is contacted about them. */
export function ResidentEditPage() {
  const { id = '' } = useParams();
  const { token, user } = useAuth();
  const { current } = useAccount();
  const navigate = useNavigate();
  const [resident, setResident] = useState<Resident | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useDocumentTitle(resident ? `${resident.name} · ${t('Edit details', '情報を編集')}` : t('Edit details', '情報を編集'));

  useEffect(() => {
    setLoadError('');
    void token()
      .then((tok) => api<Resident>(`/api/residents/${encodeURIComponent(id)}`, tok))
      .then(setResident)
      .catch((err: unknown) => setLoadError(err instanceof ApiError && err.status === 404
        ? t('This patient is not registered, or the link is out of date.', 'この利用者は登録されていないか、リンクが古くなっています。')
        : err instanceof Error ? err.message : t('Could not load this patient', 'この利用者を読み込めませんでした')));
  }, [id, token, attempt]);

  const detailLink = `/staff/residents/${encodeURIComponent(id)}`;
  const back = (
    <p className="back-link">
      <Link to={detailLink}><span aria-hidden="true">← </span>{t(`Back to ${resident?.name ?? 'the patient'}`, `${resident?.name ?? '利用者'} に戻る`)}</Link>
    </p>
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = readResidentForm(new FormData(event.currentTarget), { clearing: true });
    setBusy(true);
    setError('');
    try {
      await api<Resident>(`/api/residents/${encodeURIComponent(id)}`, await token(), { method: 'PATCH', body: JSON.stringify(body) });
      void navigate(detailLink, { state: { saved: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save these details', '情報を保存できませんでした'));
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <div className="stack page narrow">{back}<LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} /></div>;
  if (!resident) return <div className="stack page narrow">{back}<Loading layout="detail" label={t('Loading patient…', '利用者を読み込み中…')} /></div>;

  const ownership = ownershipOf(resident, user?.uid);
  if (!mayEditDetails(resident, user?.uid, current?.role)) {
    return (
      <div className="stack page narrow">
        {back}
        <section className="card stack">
          <h1>{t(`Edit ${resident.name}`, `${resident.name} の情報を編集`)}</h1>
          <p>
            {getLang() === 'ja'
              ? ownership === 'theirs'
                ? `この情報を変更できるのは、${resident.name} の担当者である ${ownerName(resident.owner!)} か管理者だけです。`
                : `${resident.name} にはまだ担当スタッフがいません。この情報を変更するには、自分を担当者にしてください。`
              : ownership === 'theirs'
                ? `Only ${ownerName(resident.owner!)}, who is responsible for ${resident.name}, or an admin can change these details.`
                : `No staff member is assigned to ${resident.name} yet. Assign yourself to change these details.`}
          </p>
          <p><Link to={detailLink}>{t(`Go to ${resident.name}`, `${resident.name} のページへ`)}</Link></p>
        </section>
      </div>
    );
  }

  return (
    <div className="stack page narrow">
      {back}
      <form className="card stack resident-form" autoComplete="off" onSubmit={(e) => void submit(e)}>
        <h1>{t(`Edit ${resident.name}`, `${resident.name} の情報を編集`)}</h1>
        <p className="meta">{t('Changes apply from the next call and the next alert. Phone numbers include the country code, such as +81 90 1234 5678.', '変更は次の電話と次の通知から反映されます。電話番号は +81 90 1234 5678 のように国番号から入力してください。')}</p>
        {ownership !== 'mine' && (
          <p className="notice" role="note">
            {getLang() === 'ja'
              ? ownership === 'theirs'
                ? `管理者として変更しています。${resident.name} の担当者は ${ownerName(resident.owner!)} です。変更は操作履歴に記録されます。`
                : `管理者として変更しています。${resident.name} にはまだ担当スタッフがいません。変更は操作履歴に記録されます。`
              : ownership === 'theirs'
                ? `You are changing these as an admin. ${ownerName(resident.owner!)} is responsible for ${resident.name}; the change is recorded in the activity log.`
                : `You are changing these as an admin. No staff member is assigned to ${resident.name} yet; the change is recorded in the activity log.`}
          </p>
        )}
        <ResidentFields resident={resident} />
        {error && <p ref={errorRef} className="error" role="alert" tabIndex={-1}>{error}</p>}
        <div className="row form-actions">
          <button type="submit" disabled={busy}>{busy ? t('Saving…', '保存中…') : t('Save changes', '変更を保存')}</button>
          <Link className="button ghost" to={detailLink}>{t('Cancel', 'キャンセル')}</Link>
        </div>
      </form>
    </div>
  );
}
