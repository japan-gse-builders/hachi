import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router';
import { useAccount } from '../account';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { LoadError, Loading } from '../components/States';
import { TeamNav } from '../components/TeamNav';
import { formatWhen } from '../format';
import { t } from '../i18n';
import { invitationEmailError, inviteColleague } from '../invitations';
import { atLeast, roleLabel, roleMeaning, type Member, type OrgInvitation, type OrgRole } from '../orgs';
import { useDocumentTitle } from '../title';

/** Who works in this organization, and for admins: inviting, changing roles, turning access off. */
export function TeamPage() {
  useDocumentTitle(t('Team', 'チーム'));
  const { token, user } = useAuth();
  const { current } = useAccount();
  const location = useLocation();
  const created = Boolean((location.state as { created?: boolean } | null)?.created);
  const isAdmin = atLeast(current?.role, 'admin');
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invitations, setInvitations] = useState<OrgInvitation[]>([]);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const tok = await token();
      const [m, i] = await Promise.all([
        api<{ members: Member[] }>('/api/organization/members', tok),
        isAdmin ? api<{ invitations: OrgInvitation[] }>('/api/organization/invitations', tok) : Promise.resolve({ invitations: [] }),
      ]);
      setMembers(m.members);
      setInvitations(i.invitations);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('Could not load the team', 'チームを読み込めませんでした'));
    }
  }, [token, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="stack page">
      <header className="page-header">
        <div>
          <h1>{current?.orgName ?? t('Team', 'チーム')}</h1>
          <p className="meta">
            {t(
              `You are ${current ? `${roleLabel(current.role).toLowerCase()} here` : 'a member'}. ${current ? roleMeaning(current.role) : ''}`,
              `あなたは${current ? `この事業所の${roleLabel(current.role)}` : 'メンバー'}です。${current ? roleMeaning(current.role) : ''}`,
            )}
          </p>
        </div>
      </header>
      <TeamNav />
      {created && (
        <p className="notice-success card" role="status">
          {t(
            'Your organization is ready. Invite your colleagues below, then add your first patient.',
            '事業所の準備ができました。下から同僚を招待し、最初の利用者を登録してください。',
          )}
        </p>
      )}
      {loadError && <LoadError message={loadError} onRetry={() => void load()} />}
      {!members && !loadError && <Loading label={t('Loading the team…', 'チームを読み込み中…')} />}
      {members && (
        <>
          {isAdmin && <InviteForm onInvited={load} />}
          {isAdmin && invitations.length > 0 && <PendingInvitations invitations={invitations} onChanged={load} />}
          <MemberList members={members} myUid={user?.uid ?? ''} myRole={current?.role ?? 'member'} onChanged={load} />
        </>
      )}
    </div>
  );
}

function InviteForm({ onInvited }: { onInvited: () => Promise<void> }) {
  const { token, sendInvitationEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const { invitation, emailError } = await inviteColleague({ email: email.trim(), role }, await token(), sendInvitationEmail);
      if (emailError) {
        setError(t(
          `The invitation for ${invitation.email} was saved, but its first email attempt failed. ${emailError}`,
          `${invitation.email} への招待は保存されましたが、最初のメール送信に失敗しました。${emailError}`,
        ));
      } else {
        setStatus(t(
          `Sign-in email sent to ${invitation.email}. They can open the link, confirm their email address, and choose Join to accept your invitation.`,
          `${invitation.email} にサインイン用メールを送信しました。相手はリンクを開いてメールアドレスを確認し、「参加」を選ぶと招待を受け入れられます。`,
        ));
      }
      setEmail('');
      await onInvited();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not invite them', '招待できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="invite-heading">
      <h2 id="invite-heading">{t('Invite a colleague', '同僚を招待')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p className="notice-success" role="status">{status}</p>}
      <div className="field-grid">
        <label>
          {t('Their work email', '相手の仕事用メールアドレス')}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} spellCheck={false} autoComplete="off" />
        </label>
        <label>
          {t('Role', '権限')}
          <select value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')}>
            <option value="member">{t('Member', 'メンバー')}{t(': ', '：')}{roleMeaning('member')}</option>
            <option value="admin">{t('Admin', '管理者')}{t(': ', '：')}{roleMeaning('admin')}</option>
          </select>
        </label>
      </div>
      <p className="meta">
        {t(
          'We will email them a sign-in link. They can create an account or sign in, then review and accept the invitation. Only an account that has confirmed this address can join. Invitations are open for 14 days.',
          'サインイン用リンクをメールで送ります。相手はアカウントを作成するかサインインして、招待内容を確認のうえ受け入れます。参加できるのは、このアドレスを確認済みのアカウントだけです。招待の有効期間は 14 日間です。',
        )}
      </p>
      <div className="form-actions">
        <button type="submit" disabled={busy || !email.trim()}>{busy ? t('Inviting…', '招待中…') : t('Invite', '招待')}</button>
      </div>
    </form>
  );
}

function PendingInvitations({ invitations, onChanged }: { invitations: OrgInvitation[]; onChanged: () => Promise<void> }) {
  const { token, sendInvitationEmail } = useAuth();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const send = async (invitation: OrgInvitation) => {
    if (invitation.expired) return;
    setBusy(`${invitation.id}/email`);
    setError('');
    setStatus('');
    try {
      await sendInvitationEmail(invitation.email);
      setStatus(t(
        `Sign-in email sent to ${invitation.email}. If it does not arrive in a few minutes, ask them to check their spam or junk folder.`,
        `${invitation.email} にサインイン用メールを送信しました。数分たっても届かない場合は、迷惑メールフォルダを確認するよう伝えてください。`,
      ));
    } catch (err) {
      setError(t(`Email to ${invitation.email} was not sent. ${invitationEmailError(err)}`, `${invitation.email} へのメールは送信されませんでした。${invitationEmailError(err)}`));
    } finally {
      setBusy('');
    }
  };

  const withdraw = async (id: string) => {
    setBusy(`${id}/withdraw`);
    setError('');
    setStatus('');
    try {
      await api(`/api/organization/invitations/${encodeURIComponent(id)}`, await token(), { method: 'DELETE' });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not withdraw it', '招待を取り消せませんでした'));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card stack" aria-labelledby="pending-heading">
      <h2 id="pending-heading">{t('Waiting to join', '参加待ち')}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {status && <p className="notice-success" role="status">{status}</p>}
      <p className="meta">
        {t(
          'Send a new sign-in email if the first one was not received or its link expired. This keeps the existing invitation and role.',
          '最初のメールが届かなかった場合やリンクの期限が切れた場合は、サインイン用メールを再送してください。招待と権限はそのまま引き継がれます。',
        )}
      </p>
      <ul className="access-list">
        {invitations.map((i) => (
          <li key={i.id}>
            <div className="access-row">
              <div>
                <p className="access-email">{i.email} <span className={`badge role-${i.role}`}>{roleLabel(i.role)}</span> {i.expired && <span className="badge status-off">{t('Expired', '期限切れ')}</span>}</p>
                <p className="meta">
                  {t(
                    `${i.invitedBy ? `Invited by ${i.invitedBy} ` : 'Invited '}${formatWhen(i.createdAt)}.`,
                    `${formatWhen(i.createdAt)} に${i.invitedBy ? ` ${i.invitedBy} が` : ''}招待。`,
                  )}{' '}
                  {i.expired
                    ? t('Withdraw it and invite them again.', '取り消してから、もう一度招待してください。')
                    : t(`Open until ${formatWhen(i.expiresAt)}.`, `${formatWhen(i.expiresAt)} まで有効です。`)}
                </p>
              </div>
              <div className="member-controls">
                <button type="button" className="ghost" disabled={Boolean(busy) || i.expired} onClick={() => void send(i)}>
                  {busy === `${i.id}/email` ? t('Sending…', '送信中…') : t('Send sign-in email', 'サインイン用メールを送信')}
                </button>
                <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => void withdraw(i.id)}>
                  {busy === `${i.id}/withdraw` ? t('Withdrawing…', '取り消し中…') : t('Withdraw', '取り消す')}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemberList({ members, myUid, myRole, onChanged }: { members: Member[]; myUid: string; myRole: OrgRole; onChanged: () => Promise<void> }) {
  const active = members.filter((m) => m.status === 'active').length;
  return (
    <section className="card stack" aria-labelledby="members-heading">
      <h2 id="members-heading">{t(`Members (${active})`, `メンバー（${active} 人）`)}</h2>
      <ul className="access-list">
        {members.map((m) => <MemberRow key={m.uid} member={m} self={m.uid === myUid} myRole={myRole} onChanged={onChanged} />)}
      </ul>
    </section>
  );
}

function MemberRow({ member, self, myRole, onChanged }: { member: Member; self: boolean; myRole: OrgRole; onChanged: () => Promise<void> }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmOwner, setConfirmOwner] = useState(false);
  // Mirrors the API: admins manage members and admins, owners manage everyone, nobody manages themselves.
  const canManage = !self && atLeast(myRole, 'admin') && (member.role !== 'owner' || myRole === 'owner');
  const who = member.name ?? member.email;

  const run = async (path: string, init: RequestInit) => {
    setBusy(true);
    setError('');
    try {
      await api(path, await token(), init);
      setConfirmRemove(false);
      setConfirmOwner(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : t('Could not save that', '保存できませんでした'));
    } finally {
      setBusy(false);
    }
  };
  const url = `/api/organization/members/${encodeURIComponent(member.uid)}`;
  const patch = (body: object) => run(url, { method: 'PATCH', body: JSON.stringify(body) });

  return (
    <li>
      <div className="access-row">
        <div>
          <p>
            <span className="member-name">{who}</span>
            {self && <span className="meta">{t(' (you)', '（あなた）')}</span>}{' '}
            <span className={`badge role-${member.role}`}>{roleLabel(member.role)}</span>{' '}
            {member.status === 'disabled' && <span className="badge status-off">{t('Access off', 'アクセス停止中')}</span>}
          </p>
          <p className="meta">{member.name ? `${member.email} · ` : ''}{t(`Joined ${formatWhen(member.joinedAt)}`, `${formatWhen(member.joinedAt)} に参加`)}</p>
        </div>
        {canManage && (
          <div className="member-controls">
            <label className="sr-only" htmlFor={`role-${member.uid}`}>{t(`Role for ${who}`, `${who} の権限`)}</label>
            <select
              id={`role-${member.uid}`}
              value={confirmOwner ? 'owner' : member.role}
              disabled={busy}
              onChange={(e) => {
                // Only an owner can undo it, and they cannot undo it themselves, so it is asked first.
                if (e.target.value === 'owner') setConfirmOwner(true);
                else {
                  setConfirmOwner(false);
                  void patch({ role: e.target.value });
                }
              }}
            >
              <option value="member">{roleLabel('member')}</option>
              <option value="admin">{roleLabel('admin')}</option>
              {myRole === 'owner' && <option value="owner">{roleLabel('owner')}</option>}
            </select>
            <button type="button" className="ghost" disabled={busy} onClick={() => void patch({ status: member.status === 'active' ? 'disabled' : 'active' })}>
              {member.status === 'active' ? t('Turn off access', 'アクセスを停止') : t('Turn access back on', 'アクセスを再開')}
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setConfirmRemove(true)}>{t('Remove', '削除')}</button>
          </div>
        )}
      </div>
      {confirmOwner && (
        <div className="stack confirm notice">
          <p>
            {t(
              `Make ${who} an owner? Owners can do everything, including managing other owners and billing. They cannot step down themselves; another owner has to change their role.`,
              `${who} をオーナーにしますか？ オーナーは他のオーナーや請求の管理を含め、すべての操作ができます。自分でオーナーを降りることはできず、権限の変更には別のオーナーが必要です。`,
            )}
          </p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void patch({ role: 'owner' })}>{busy ? t('Saving…', '保存中…') : t(`Make ${who} an owner`, `${who} をオーナーにする`)}</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setConfirmOwner(false)}>{t('Cancel', 'キャンセル')}</button>
          </div>
        </div>
      )}
      {confirmRemove && (
        <div className="stack confirm notice">
          <p>
            {t(
              `Remove ${who} from the organization? Patients they are responsible for become unassigned. To keep things as they are for someone who will be back, turn off their access instead.`,
              `${who} を事業所から削除しますか？ この人が担当している利用者は担当者なしになります。戻ってくる予定の人なら、削除せずにアクセスを停止すると今の設定を残せます。`,
            )}
          </p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void run(url, { method: 'DELETE' })}>{busy ? t('Removing…', '削除中…') : t(`Remove ${who}`, `${who} を削除`)}</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setConfirmRemove(false)}>{t('Cancel', 'キャンセル')}</button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}
