import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAccount } from '../account';
import { api, ORG_HEADER } from '../api';
import { useAuth } from '../auth';
import { LoadError, Loading } from '../components/States';
import { t } from '../i18n';
import { roleLabel, type MembershipSummary } from '../orgs';
import { useDocumentTitle } from '../title';
import '../styles/accounts.css';

/** Firebase's own codes, because "wrong password" and "too weak" need different actions. */
function passwordError(code: string | undefined, fallback: string): string {
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return t('Your current password was not accepted.', '現在のパスワードが正しくありません。');
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
    return t('Choose a longer password, with a mix of letters and numbers.', '英字と数字を組み合わせた、より長いパスワードにしてください。');
  }
  if (code === 'auth/too-many-requests') return t('Too many attempts. Wait a few minutes and try again.', '試行回数が多すぎます。数分待ってから再試行してください。');
  if (code === 'auth/requires-recent-login') return t('Sign out and sign in again, then change your password.', '一度サインアウトしてサインインし直してから、パスワードを変更してください。');
  return fallback;
}

/** The signed-in person: their name, how they sign in, their organizations, and their sessions. */
export function AccountPage() {
  useDocumentTitle(t('Your account', 'アカウント'));
  const { me, loading, error, refresh } = useAccount();
  if (error) return <LoadError message={error} onRetry={() => void refresh()} />;
  if (loading || !me) return <Loading />;
  return (
    <div className="stack page narrow centered">
      <header className="page-header">
        <div>
          <h1>{t('Your account', 'アカウント')}</h1>
          <p className="meta">{me.email}{me.emailVerified ? '' : t(' · not confirmed yet', ' · 未確認')}</p>
        </div>
      </header>
      {me.phonesMasked ? (
        <ProfileCard key="masked" name={me.name ?? ''} phone="" sms="" masked={{ phone: me.phone, sms: me.sms }} />
      ) : (
        <ProfileCard name={me.name ?? ''} phone={me.phone ?? ''} sms={me.sms ?? ''} />
      )}
      <PasswordCard email={me.email} />
      <OrganizationsCard memberships={me.memberships} uid={me.uid} />
      <SessionsCard />
    </div>
  );
}

/**
 * The name colleagues see, and the numbers alerts reach them on as staff in charge of a patient.
 * In a demo organization the numbers arrive masked: they are shown as they are, and the fields
 * start empty, so a number only changes when a new one is typed.
 */
function ProfileCard({ name: initialName, phone: initialPhone, sms: initialSms, masked }: {
  name: string;
  phone: string;
  sms: string;
  masked?: { phone: string | null; sms: string | null };
}) {
  const { token } = useAuth();
  const { refresh } = useAccount();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [sms, setSms] = useState(initialSms);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const changed = name.trim() !== initialName || phone.trim() !== initialPhone || sms.trim() !== initialSms;
  // Patients they are in charge of would be left with no number for alerts.
  const removingPhone = !masked && Boolean(initialPhone) && !phone.trim();
  const current = (n: string | null | undefined) => (n ? t(`Now ${n}; type a new number to change it`, `現在は ${n}。変更するには新しい番号を入力`) : undefined);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await api('/api/me', await token(), {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(sms.trim() ? { sms: sms.trim() } : initialSms ? { sms: null } : {}),
        }),
      });
      const next = await refresh();
      setPhone(masked ? '' : (next?.phone ?? phone.trim()));
      setSms(masked ? '' : (next?.sms ?? ''));
      setStatus(t(
        'Saved. Colleagues see this name, and alerts about patients you are in charge of use these numbers, from now on.',
        '保存しました。今後はこの名前が同僚に表示され、担当する利用者に関する通知はこれらの番号に届きます。',
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save your details', '情報を保存できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="profile-heading">
      <h2 id="profile-heading">{t('Your name and numbers', '名前と電話番号')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p className="notice-success" role="status">{status}</p>}
      <label>
        {t('Display name', '表示名')}
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" />
      </label>
      <p className="meta">{t('Shown on the team list, beside patients you are responsible for, and in the activity log.', 'チームの一覧、担当する利用者の横、操作履歴に表示されます。')}</p>
      <label>
        {t('Phone, for emergency calls', '緊急時の電話番号')}
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required={!masked && Boolean(initialPhone)} placeholder={current(masked?.phone) ?? '+81312345678'} spellCheck={false} autoComplete="tel" />
      </label>
      <label>
        <span>{t('Mobile for text alerts', 'SMS 通知用の携帯番号')} <span className="hint">{t('(optional)', '（任意）')}</span></span>
        <input type="tel" value={sms} onChange={(e) => setSms(e.target.value)} placeholder={current(masked?.sms) ?? '+819012345678'} spellCheck={false} autoComplete="tel" />
      </label>
      {masked && (
        <p className="meta">
          {t(
            'You belong to a demo organization, so your numbers are shown masked. Its alerts reach you only if your number is one of its registered test phones.',
            'デモ事業所に所属しているため、番号は伏せて表示されます。通知が届くのは、あなたの番号がその事業所に登録されたテスト用の電話番号である場合だけです。',
          )}
        </p>
      )}
      <p className="meta">
        {t(
          'You are the staff in charge of the patients you are responsible for, so their alerts come to these numbers and to your email. You can only be made responsible for a patient once you have added a phone number.',
          'あなたは担当する利用者の担当者なので、その利用者の通知はこれらの番号とメールに届きます。利用者の担当者になるには、電話番号の登録が必要です。',
        )}
      </p>
      {removingPhone && (
        <p className="field-error">
          {t('Patients you are in charge of need a number for alerts. Change it instead of removing it.', '担当する利用者の通知には番号が必要です。削除せずに変更してください。')}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" disabled={busy || !name.trim() || !changed || removingPhone}>{busy ? t('Saving…', '保存中…') : t('Save', '保存')}</button>
      </div>
    </form>
  );
}

function PasswordCard({ email }: { email: string | null }) {
  const { hasPassword, changePassword, sendPasswordReset } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setStatus('');
    if (next.length < 8) return setError(t('Use at least 8 characters.', '8 文字以上にしてください。'));
    if (next !== repeat) return setError(t('The two new passwords are different.', '新しいパスワードが一致しません。'));
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      setStatus(t(
        'Password changed. Other devices stay signed in; sign out everywhere below if you are changing it because of a lost device.',
        'パスワードを変更しました。他の端末はサインインしたままです。端末の紛失が理由で変更した場合は、下の「すべての端末でサインアウト」を使ってください。',
      ));
    } catch (err) {
      setError(passwordError((err as { code?: string }).code, t('Could not change the password.', 'パスワードを変更できませんでした。')));
    } finally {
      setBusy(false);
    }
  };

  const sendSetLink = async () => {
    if (!email) return;
    setBusy(true);
    setError('');
    try {
      await sendPasswordReset(email);
      setStatus(t(`We sent a link to ${email} to choose a password.`, `パスワードを設定するためのリンクを ${email} に送信しました。`));
    } catch (err) {
      setError(passwordError((err as { code?: string }).code, t('Could not send the email.', 'メールを送信できませんでした。')));
    } finally {
      setBusy(false);
    }
  };

  if (!hasPassword) {
    return (
      <section className="card stack" aria-labelledby="password-heading">
        <h2 id="password-heading">{t('Password', 'パスワード')}</h2>
        <p>{t('You sign in with Google or an email link, so this account has no password.', 'Google またはメールのリンクでサインインしているため、このアカウントにはパスワードがありません。')}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {status && <p className="notice-success" role="status">{status}</p>}
        {email && <p><button type="button" className="ghost" disabled={busy} onClick={() => void sendSetLink()}>{t('Email me a link to set a password', 'パスワード設定用のリンクをメールで受け取る')}</button></p>}
      </section>
    );
  }

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="password-heading">
      <h2 id="password-heading">{t('Change password', 'パスワードの変更')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p className="notice-success" role="status">{status}</p>}
      <input type="email" autoComplete="username" value={email ?? ''} readOnly hidden />
      <label>
        {t('Current password', '現在のパスワード')}
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </label>
      <label>
        {t('New password', '新しいパスワード')}
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
      </label>
      <label>
        {t('New password again', '新しいパスワード（確認）')}
        <input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required minLength={8} />
      </label>
      <div className="form-actions">
        <button type="submit" disabled={busy || !current || !next || !repeat}>{busy ? t('Changing…', '変更中…') : t('Change password', 'パスワードを変更')}</button>
      </div>
    </form>
  );
}

function OrganizationsCard({ memberships, uid }: { memberships: MembershipSummary[]; uid: string }) {
  const { token } = useAuth();
  const { refresh, current } = useAccount();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const leave = async (orgId: string) => {
    setBusy(true);
    setError('');
    try {
      // For this organization, whichever one the rest of the app is acting for.
      await api(`/api/organization/members/${encodeURIComponent(uid)}`, await token(), { method: 'DELETE', headers: { [ORG_HEADER]: orgId } });
      setLeaving(null);
      const next = await refresh();
      if (next && !next.memberships.some((m) => m.status === 'active')) void navigate('/staff/welcome');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not leave', '退出できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="orgs-heading">
      <h2 id="orgs-heading">{t('Organizations', '事業所')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {memberships.length === 0 && (
        <p>
          {t(
            <>You do not belong to an organization yet. <Link to="/staff/welcome">Join or create one</Link>.</>,
            <>まだどの事業所にも所属していません。<Link to="/staff/welcome">事業所に参加するか作成</Link>してください。</>,
          )}
        </p>
      )}
      {memberships.length > 0 && (
        <ul className="access-list">
          {memberships.map((m) => (
            <li key={m.orgId}>
              <div className="access-row">
                <div>
                  <p>
                    <strong>{m.orgName}</strong> <span className={`badge role-${m.role}`}>{roleLabel(m.role)}</span>{' '}
                    {m.status === 'disabled' && <span className="badge status-off">{t('Access off', 'アクセス停止中')}</span>}
                    {m.orgStatus === 'suspended' && <span className="badge status-off">{t('Suspended', '利用停止中')}</span>}
                  </p>
                  {current?.orgId === m.orgId && <p className="meta">{t('Working here now', '現在この事業所で作業中')}</p>}
                </div>
                {m.status === 'active' && <button type="button" className="ghost" disabled={busy} onClick={() => setLeaving(m.orgId)}>{t('Leave', '退出')}</button>}
              </div>
              {leaving === m.orgId && (
                <div className="stack confirm notice">
                  <p>
                    {t(
                      `Leave ${m.orgName}? Patients you are responsible for there become unassigned, and you will need a new invitation to come back.`,
                      `${m.orgName}から退出しますか？ この事業所で担当している利用者は担当者なしになり、戻るには新しい招待が必要です。`,
                    )}
                  </p>
                  <div className="row">
                    <button type="button" disabled={busy} onClick={() => void leave(m.orgId)}>
                      {busy ? t('Leaving…', '退出中…') : t(`Leave ${m.orgName}`, `${m.orgName}から退出`)}
                    </button>
                    <button type="button" className="ghost" disabled={busy} onClick={() => setLeaving(null)}>{t('Cancel', 'キャンセル')}</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="meta"><Link to="/staff/welcome">{t('Join another organization, or create one', '別の事業所に参加する、または作成する')}</Link></p>
    </section>
  );
}

function SessionsCard() {
  const { token, signOut } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const signOutEverywhere = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/me/sign-out-everywhere', await token(), { method: 'POST' });
      await signOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not sign out everywhere', 'すべての端末でのサインアウトができませんでした'));
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="sessions-heading">
      <h2 id="sessions-heading">{t('Signed-in devices', 'サインイン中の端末')}</h2>
      <p>
        {t(
          'Lost a phone, or signed in on a shared computer? Sign out everywhere, including here. Each device then has to sign in again.',
          '電話を紛失した、または共有のパソコンでサインインした場合は、この端末を含むすべての端末でサインアウトしてください。各端末で再度サインインが必要になります。',
        )}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {!confirming && <p><button type="button" className="ghost" onClick={() => setConfirming(true)}>{t('Sign out everywhere', 'すべての端末でサインアウト')}</button></p>}
      {confirming && (
        <div className="stack confirm notice">
          <p>{t('Sign out of Hachi staff on every device, including this one?', 'この端末を含むすべての端末で、Hachi のスタッフ用画面からサインアウトしますか？')}</p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void signOutEverywhere()}>{busy ? t('Signing out…', 'サインアウト中…') : t('Sign out everywhere', 'すべての端末でサインアウト')}</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel', 'キャンセル')}</button>
          </div>
        </div>
      )}
    </section>
  );
}
