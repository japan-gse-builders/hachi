import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth';
import { t } from '../i18n';
import { sectionOf } from '../signin';
import { Loading } from '../components/States';
import { useDocumentTitle } from '../title';

export function FamilyFinishPage() {
  useDocumentTitle(t('Finish signing in', 'サインインの完了'));
  const { user, ready, isSignInLink, storedLinkEmail, finishSignInLink } = useAuth();
  const location = useLocation();
  const section = sectionOf(location.pathname) ?? 'family';
  const invitation = section === 'staff' && new URLSearchParams(location.search).get('invitation') === '1';
  const href = window.location.href;
  const valid = isSignInLink(href);
  // A colleague sent this link, so a remembered address may belong to someone else on this device.
  const [email, setEmail] = useState(invitation ? '' : storedLinkEmail() ?? '');
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);

  const finish = async (address: string) => {
    setBusy(true);
    setError('');
    try {
      await finishSignInLink(address.trim(), href);
      setCompletedEmail(address.trim().toLowerCase());
    } catch {
      setError(t(
        'Could not finish signing in. Check that you entered the email address that received this link. If the link has expired or was already used, ask for a new one.',
        'サインインを完了できませんでした。このリンクを受け取ったメールアドレスを入力したかご確認ください。リンクの有効期限が切れているか、すでに使われている場合は、新しいリンクをお求めください。',
      ));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const stored = invitation ? null : storedLinkEmail();
    if (ready && valid && stored && !tried.current) {
      tried.current = true;
      void finish(stored);
    }
    // Runs once for the link in the address bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, valid, invitation]);

  if (!ready) return <Loading />;
  // Wait for the completed identity, even if this browser was already signed in as someone else.
  if (completedEmail) {
    if (user?.email?.toLowerCase() !== completedEmail) return <Loading label={t('Signing you in…', 'サインインしています…')} />;
    return <Navigate to={invitation ? '/staff/welcome' : `/${section}`} replace />;
  }
  if (user && !invitation) return <Navigate to={`/${section}`} replace />;
  if (!valid) {
    return (
      <section className="card stack narrow centered">
        <h1>{t('This link does not work', 'このリンクは使えません')}</h1>
        <p>{t(<><Link to={`/${section}/login`}>Ask for a new sign-in link</Link>.</>, <><Link to={`/${section}/login`}>新しいサインイン用リンクを受け取る</Link></>)}</p>
      </section>
    );
  }

  if (busy && !invitation && storedLinkEmail()) return <div className="narrow centered"><Loading label={t('Signing you in…', 'サインインしています…')} /></div>;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void finish(email);
  };

  return (
    <form className="card stack narrow centered" onSubmit={submit}>
      <h1>{invitation ? t('Join your team on Hachi', 'Hachi でチームに参加') : t('Confirm your email', 'メールアドレスの確認')}</h1>
      <p className="meta">{invitation
        ? t('Enter the work email address that received this link. After signing in, you can review the invitation and choose Join.', 'このリンクを受け取った仕事用のメールアドレスを入力してください。サインイン後に招待の内容を確認し、「参加する」を選べます。')
        : t('Enter the email address that received this link to finish signing in.', 'このリンクを受け取ったメールアドレスを入力して、サインインを完了してください。')}</p>
      {user && <p className="meta">{t(
        `This browser is signed in as ${user.email}. Continuing signs in with the email address you enter below.`,
        `このブラウザは ${user.email} でサインインしています。続けると、下に入力したメールアドレスでサインインし直します。`,
      )}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <label>{t('Email', 'メールアドレス')}<input type="email" autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <button type="submit" disabled={busy}>{busy ? t('Signing in…', 'サインイン中…') : t('Sign in', 'サインイン')}</button>
      {error && <p><Link to={`/${section}/login`}>{t('Ask for a new sign-in link', '新しいサインイン用リンクを受け取る')}</Link></p>}
    </form>
  );
}
