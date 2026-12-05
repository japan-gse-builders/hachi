import { useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { t } from '../i18n';

/** The code matters here: a locked-out account and a wrong password need different actions. */
function signInError(code: string | undefined): string {
  if (code === 'auth/too-many-requests') {
    return t(
      'Too many attempts from this device. Wait a few minutes, or reset your password below.',
      'この端末からの試行回数が多すぎます。数分待つか、下からパスワードを再設定してください。',
    );
  }
  if (code === 'auth/network-request-failed') {
    return t('Could not reach the sign-in service. Check your connection and try again.', 'サインインサービスに接続できませんでした。接続を確認して、再試行してください。');
  }
  if (code === 'auth/user-disabled') return t('This account is disabled. Ask an administrator to enable it.', 'このアカウントは無効になっています。管理者に有効化を依頼してください。');
  if (code === 'auth/operation-not-allowed') return t('That way of signing in is not turned on for this project.', 'このサインイン方法は有効になっていません。');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
  if (code === 'auth/account-exists-with-different-credential') {
    return t(
      'This address already signs in another way. Use a password or a sign-in link instead.',
      'このアドレスは別の方法でサインインしています。パスワードかサインイン用リンクを使ってください。',
    );
  }
  if (code === undefined) return t('Sign-in failed.', 'サインインできませんでした。');
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email') {
    return t('That email or password was not accepted.', 'メールアドレスまたはパスワードが正しくありません。');
  }
  return t(`Sign-in failed (${code}).`, `サインインできませんでした（${code}）。`);
}

function linkError(code: string | undefined): string {
  if (code === 'auth/unauthorized-continue-uri') {
    return t('This website is not allowed to send sign-in links yet. Please tell the care team.', 'このサイトはまだサインイン用リンクを送信できません。ケアチームにお知らせください。');
  }
  if (code === 'auth/invalid-email') return t('That email address does not look right.', 'メールアドレスの形式が正しくないようです。');
  if (code === 'auth/quota-exceeded' || code === 'auth/too-many-requests') {
    return t('Too many emails were sent. Please try again later.', '送信したメールが多すぎます。しばらくしてから再試行してください。');
  }
  if (code === 'auth/operation-not-allowed') {
    return t('Email sign-in links are not turned on yet. Please tell the care team.', 'メールのサインイン用リンクはまだ有効になっていません。ケアチームにお知らせください。');
  }
  return t('We could not send the email. Check the address and try again.', 'メールを送信できませんでした。アドレスを確認して、再試行してください。');
}

type Sent = 'link' | 'reset';

function sentText(sent: Sent, email: string): { title: string; body: string } {
  const title = t('Check your email', 'メールをご確認ください');
  if (sent === 'link') {
    return {
      title,
      body: t(
        `We sent a sign-in link to ${email}. Open it on this device to sign in. From then on this account has no password; use the link or Google each time, or set a password with “Reset my password”.`,
        `${email} にサインイン用リンクを送信しました。この端末でリンクを開いてサインインしてください。以後このアカウントにはパスワードがなくなります。毎回リンクか Google でサインインするか、「パスワードを再設定」でパスワードを設定してください。`,
      ),
    };
  }
  return {
    title,
    body: t(
      `We sent a password reset link to ${email}. Open it to choose a new password, then sign in again.`,
      `${email} にパスワード再設定用のリンクを送信しました。リンクを開いて新しいパスワードを決めてから、もう一度サインインしてください。`,
    ),
  };
}

/**
 * One sign-in card for staff and family: Google, a password, or a link by email. The link doubles
 * as the way in when a password is forgotten, so nobody is locked out of their own calls.
 */
export function SignInCard({ title, intro, notice, footer }: { title: string; intro: string; notice?: string; footer: ReactNode }) {
  const { signIn, signInWithGoogle, sendPasswordReset, sendSignInLink } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (what: 'google' | 'password' | 'link' | 'reset') => {
    if (what !== 'google' && !email.trim()) {
      setError(t('Enter your email address first.', '先にメールアドレスを入力してください。'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (what === 'google') await signInWithGoogle();
      else if (what === 'password') await signIn(email.trim(), password);
      else if (what === 'link') {
        await sendSignInLink(email.trim());
        setSent('link');
      } else {
        await sendPasswordReset(email.trim());
        setSent('reset');
      }
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(what === 'link' || what === 'reset' ? linkError(code) : signInError(code));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run('password');
  };

  if (sent) {
    const text = sentText(sent, email.trim());
    return (
      <section className="card stack narrow sign-in">
        <h1>{text.title}</h1>
        <p role="status">{text.body}</p>
        <p className="meta">{t('If it does not arrive in a few minutes, check your spam folder.', '数分たっても届かない場合は、迷惑メールフォルダをご確認ください。')}</p>
        <button type="button" className="ghost" onClick={() => setSent(null)}>{t('Back to sign in', 'サインインに戻る')}</button>
      </section>
    );
  }

  return (
    <form className="card stack narrow sign-in" onSubmit={submit}>
      <h1>{title}</h1>
      <p className="meta">{intro}</p>
      {notice && <p className="meta">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="ghost" disabled={busy} onClick={() => void run('google')}>{t('Continue with Google', 'Google で続ける')}</button>
      <p className="meta or-divider">{t('or', 'または')}</p>
      <label>{t('Email', 'メールアドレス')}<input type="email" autoComplete="username" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>{t('Password', 'パスワード')}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button type="submit" disabled={busy}>{busy ? t('Signing in…', 'サインイン中…') : t('Sign in', 'サインイン')}</button>
      <div className="row secondary-actions">
        <button type="button" className="subtle" disabled={busy} onClick={() => void run('reset')}>{t('Reset my password', 'パスワードを再設定')}</button>
        <button type="button" className="subtle" disabled={busy} onClick={() => void run('link')}>{t('Email me a sign-in link', 'サインイン用リンクをメールで受け取る')}</button>
      </div>
      {/* Firebase deletes an account's password as soon as a sign-in link is used on it. */}
      <p className="meta">
        {t(
          'Forgotten your password? Reset it. A sign-in link is for people who have no password: using one clears any password the account had.',
          'パスワードを忘れた場合は再設定してください。サインイン用リンクはパスワードを持たない方向けです。リンクを使うと、アカウントに設定されていたパスワードは消去されます。',
        )}
      </p>
      {footer}
    </form>
  );
}
