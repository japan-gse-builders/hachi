import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAccount } from '../account';
import { api } from '../api';
import { useAuth } from '../auth';
import { LoadError, Loading } from '../components/States';
import { formatWhen } from '../format';
import { t } from '../i18n';
import { roleLabel, timeZoneOptions } from '../orgs';
import { useDocumentTitle } from '../title';
import '../styles/accounts.css';

/**
 * Where a staff account lands until it belongs to an organization: confirm the address, then
 * join one that invited it or set up a new one. Also reachable later, to accept another invitation.
 */
export function WelcomePage() {
  useDocumentTitle(t('Get started', 'はじめに'));
  const { me, current, loading, error, refresh } = useAccount();
  if (error) return <LoadError message={error} onRetry={() => void refresh()} />;
  if (loading || !me) return <Loading />;
  if (!me.email) {
    return (
      <section className="card stack narrow centered">
        <h1>{t('Staff accounts need an email address', 'スタッフのアカウントにはメールアドレスが必要です')}</h1>
        <p>{t('This account signs in without one. Sign out, then sign in with Google or with your work email.', 'このアカウントはメールアドレスなしでサインインしています。サインアウトしてから、Google または仕事用のメールアドレスでサインインしてください。')}</p>
      </section>
    );
  }
  if (!me.emailVerified) return <ConfirmEmail email={me.email} />;

  const disabled = me.memberships.filter((m) => m.status === 'disabled');
  const suspended = me.memberships.filter((m) => m.status === 'active' && m.orgStatus === 'suspended');
  return (
    <div className="stack page narrow centered">
      <header className="page-header">
        <div>
          <h1>{current ? t('Join or create an organization', '事業所に参加・作成する') : t('Welcome to Hachi', 'Hachi へようこそ')}</h1>
          <p className="meta">{t(`Signed in as ${me.email}`, `${me.email} でサインイン中`)}</p>
        </div>
      </header>
      {current && (
        <p className="notice card">
          {t(
            <>You are working in <strong>{current.orgName}</strong>. <Link to="/staff">Go to the queue</Link>.</>,
            <>現在 <strong>{current.orgName}</strong> で作業中です。<Link to="/staff">対応一覧へ移動</Link></>,
          )}
        </p>
      )}
      {disabled.map((m) => (
        <p key={m.orgId} className="notice notice-warning card" role="status">
          {t(
            <>Your access to <strong>{m.orgName}</strong> has been turned off. Ask one of its admins to turn it back on.</>,
            <><strong>{m.orgName}</strong> へのアクセスは停止されています。この事業所の管理者に再開を依頼してください。</>,
          )}
        </p>
      ))}
      {suspended.map((m) => (
        <p key={m.orgId} className="notice notice-warning card" role="status">
          {t(
            <><strong>{m.orgName}</strong> is suspended. Contact Hachi support.</>,
            <><strong>{m.orgName}</strong> は利用停止中です。Hachi サポートにお問い合わせください。</>,
          )}
        </p>
      ))}
      <Invitations />
      <CreateOrganization />
    </div>
  );
}

function ConfirmEmail({ email }: { email: string }) {
  const { confirmEmail, reloadUser } = useAuth();
  const { refresh } = useAccount();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (what: 'send' | 'check') => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (what === 'send') {
        await confirmEmail();
        setStatus(t(`We sent a confirmation link to ${email}. Open it, then come back here.`, `${email} に確認用のリンクを送信しました。リンクを開いてから、この画面に戻ってください。`));
      } else {
        await reloadUser();
        const next = await refresh();
        if (next && !next.emailVerified) {
          setStatus(t('Not confirmed yet. Open the link in the email we sent, then try again.', 'まだ確認されていません。送信したメールのリンクを開いてから、再試行してください。'));
        }
      }
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(
        code === 'auth/too-many-requests'
          ? t('Too many emails were sent. Wait a few minutes and try again.', '送信したメールが多すぎます。数分待ってから再試行してください。')
          : err instanceof Error ? err.message : t('That did not work', 'うまくいきませんでした'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack narrow centered" aria-labelledby="confirm-heading">
      <h1 id="confirm-heading">{t('Confirm your email address', 'メールアドレスの確認')}</h1>
      <p>
        {t(
          <>
            Invitations, the team list and the activity log all go by email, so Hachi needs to know <strong>{email}</strong> is yours
            before you join or set up an organization.
          </>,
          <>
            招待、チームの一覧、操作履歴はすべてメールアドレスで管理されます。そのため、事業所に参加または作成する前に、<strong>{email}</strong> があなたのアドレスであることを確認する必要があります。
          </>,
        )}
      </p>
      {status && <p className="notice-success" role="status">{status}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" disabled={busy} onClick={() => void run('send')}>{t('Send confirmation email', '確認メールを送信')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => void run('check')}>{t('I have confirmed it', '確認しました')}</button>
      </div>
    </section>
  );
}

function Invitations() {
  const { me, refresh } = useAccount();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const invitations = me?.invitations ?? [];
  if (!invitations.length) return null;

  const decide = async (id: string, decision: 'accept' | 'decline') => {
    setBusy(`${id}/${decision}`);
    setError('');
    try {
      const res = await api<{ orgId: string } | { status: string }>(`/api/invitations/${encodeURIComponent(id)}/${decision}`, await token(), { method: 'POST' });
      await refresh('orgId' in res ? res.orgId : undefined);
      if (decision === 'accept') void navigate('/staff');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not answer that invitation', '招待に回答できませんでした'));
      await refresh();
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card stack" aria-labelledby="invitations-heading">
      <h2 id="invitations-heading">{t('Invitations', '招待')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="access-list">
        {invitations.map((i) => (
          <li key={i.id}>
            <div className="access-row">
              <div>
                <p><strong>{i.orgName}</strong> · {roleLabel(i.role)}</p>
                <p className="meta">
                  {t(
                    `${i.invitedBy ? `Invited by ${i.invitedBy}. ` : ''}Open until ${formatWhen(i.expiresAt)}.`,
                    `${i.invitedBy ? `${i.invitedBy} からの招待。` : ''}${formatWhen(i.expiresAt)} まで有効です。`,
                  )}
                </p>
                {!i.orgVerified && (
                  <p className="meta">
                    {t(
                      'Hachi has not verified this organization yet: these names are as it typed them. Join only if you know who sent it.',
                      'この事業所はまだ Hachi による確認が済んでいません。表示されている名前は事業所が入力したままのものです。送り主に心当たりがある場合のみ参加してください。',
                    )}
                  </p>
                )}
              </div>
              <div className="row">
                <button type="button" disabled={Boolean(busy)} onClick={() => void decide(i.id, 'accept')}>
                  {busy === `${i.id}/accept` ? t('Joining…', '参加中…') : t('Join', '参加')}
                </button>
                <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => void decide(i.id, 'decline')}>
                  {busy === `${i.id}/decline` ? t('Declining…', '辞退中…') : t('Decline', '辞退')}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreateOrganization() {
  const { token } = useAuth();
  const { refresh, me } = useAccount();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [timeZone, setTimeZone] = useState('Asia/Tokyo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const invited = Boolean(me?.invitations.length);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api<{ orgId: string }>('/api/organizations', await token(), { method: 'POST', body: JSON.stringify({ name: name.trim(), timeZone }) });
      await refresh(res.orgId);
      void navigate('/staff/team', { state: { created: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not create the organization', '事業所を作成できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="create-heading">
      <h2 id="create-heading">{invited ? t('Or set up a new organization', 'または新しい事業所を作成') : t('Set up your organization', '事業所を作成')}</h2>
      <p className="meta">
        {t(
          `For a care company or team starting with Hachi. You will be its owner and can invite your colleagues next. If your organization already uses Hachi, ask one of its admins to invite ${me?.email ?? 'you'} instead.`,
          `Hachi を新しく導入する介護事業者やチーム向けです。あなたがオーナーとなり、続けて同僚を招待できます。すでに Hachi を使っている事業所の方は、その事業所の管理者に${me?.email ? ` ${me.email} ` : 'あなた'}を招待するよう依頼してください。`,
        )}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      <label>
        {t('Organization name', '事業所名')}
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="organization" />
      </label>
      <label>
        {t('Time zone', 'タイムゾーン')}
        <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
          {timeZoneOptions().map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </label>
      <p className="meta">
        {t(
          'New patients get this time zone for their daily call. Starts on the trial plan: up to 20 patients and 10 staff.',
          '新しく登録する利用者の毎日の電話には、このタイムゾーンが使われます。最初はトライアルプランで、利用者 20 人・スタッフ 10 人まで利用できます。',
        )}
      </p>
      <div className="form-actions">
        <button type="submit" disabled={busy || !name.trim()}>{busy ? t('Creating…', '作成中…') : t('Create organization', '事業所を作成')}</button>
      </div>
    </form>
  );
}
