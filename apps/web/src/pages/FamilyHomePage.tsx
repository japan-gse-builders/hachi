import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../api';
import { useAuth } from '../auth';
import { ResidentAvatar } from '../components/ResidentAvatar';
import { LoadError, Loading } from '../components/States';
import { getLang, t } from '../i18n';
import { useDocumentTitle } from '../title';
import type { Portrait } from '../types';

interface FamilyResident {
  id: string;
  name: string;
  portrait?: Portrait | null;
}

export function FamilyHomePage() {
  useDocumentTitle(t('Family', 'ご家族'));
  const { token, user, confirmEmail } = useAuth();
  const [residents, setResidents] = useState<FamilyResident[] | null>(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // FAM-01: the API only matches contacts Firebase has verified, and a new password account is not.
  const unverified = Boolean(user && !user.emailVerified && !user.phoneNumber);
  useEffect(() => {
    if (unverified) return;
    void token()
      .then((tok) => api<{ residents: FamilyResident[] }>(`/api/family/residents?locale=${getLang()}`, tok))
      .then((data) => setResidents(data.residents))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : t('Could not load', '読み込めませんでした')));
  }, [token, unverified, attempt]);

  const sendLink = () => {
    setSending(true);
    setSendError('');
    void confirmEmail()
      .then(() => setSent(true))
      .catch(() => setSendError(t('We could not send the email. Please try again in a few minutes.', 'メールを送信できませんでした。数分後にもう一度お試しください。')))
      .finally(() => setSending(false));
  };

  if (unverified) {
    return (
      <section className="card stack narrow centered">
        <h1>{t('Confirm your email address', 'メールアドレスの確認')}</h1>
        {sent ? (
          <p role="status">
            {t(
              `We sent a link to ${user?.email}. Open it, and you will come straight back here. Your password still works.`,
              `${user?.email} にリンクをお送りしました。リンクを開くと、この画面に戻ります。パスワードはこれまでどおりお使いいただけます。`,
            )}
          </p>
        ) : (
          <>
            <p>{t("Before we show you anyone's daily calls, we need to know this address is yours. We will email you a link to confirm it.", '毎日の電話の様子をお見せする前に、このメールアドレスがご本人のものか確認させてください。確認用のリンクをメールでお送りします。')}</p>
            {sendError && <p className="error" role="alert">{sendError}</p>}
            <p><button type="button" disabled={sending} onClick={sendLink}>{sending ? t('Sending…', '送信中…') : t('Email me a link', 'リンクをメールで受け取る')}</button></p>
          </>
        )}
      </section>
    );
  }
  if (error) {
    return (
      <div className="narrow centered">
        <LoadError message={error} onRetry={() => { setError(''); setAttempt((n) => n + 1); }} />
      </div>
    );
  }
  if (!residents) return <div className="narrow centered"><Loading label={t('Loading…', '読み込み中…')} /></div>;
  if (residents.length === 1) return <Navigate to={`/family/residents/${residents[0]!.id}`} replace />;
  if (residents.length === 0) {
    return (
      <section className="card stack narrow centered">
        <h1>{t('No one is linked to this email yet', 'このメールアドレスには、まだどなたも登録されていません')}</h1>
        <p>{t(
          `You are signed in as ${user?.email}. Ask the care team to add this address as the family contact.`,
          `${user?.email} でサインインしています。このアドレスをご家族の連絡先として登録するよう、ケアチームにご依頼ください。`,
        )}</p>
      </section>
    );
  }
  return (
    <div className="stack page narrow centered">
      <h1>{t('Who would you like to check on?', 'どなたのご様子を確認しますか？')}</h1>
      <div className="tiles tiles-compact">
        {residents.map((r) => (
          <Link key={r.id} className="card card-link" to={`/family/residents/${r.id}`}>
            <span className="resident-heading">
              <ResidentAvatar id={r.id} name={r.name} portrait={r.portrait} />
              <h2>{r.name}</h2>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
