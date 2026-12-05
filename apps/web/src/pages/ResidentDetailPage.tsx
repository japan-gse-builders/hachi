import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useAccount } from '../account';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { ResidentAvatar } from '../components/ResidentAvatar';
import { ResidentConsentCard } from '../components/ResidentConsentCard';
import { DailyCallSchedule } from '../components/DailyCallSchedule';
import { LoadError, Loading } from '../components/States';
import { formatWhen, phoneDisplay } from '../format';
import { dateLocale, getLang, t } from '../i18n';
import { atLeast, memberLabel, type Member } from '../orgs';
import { FAMILY_ACCESS_MAX, mayEditDetails, ownerName, ownershipOf } from '../ownership';
import { useDocumentTitle } from '../title';
import type { FamilyAccess, Resident } from '../types';

type AccessResult = { outcome: string; familyAccess: FamilyAccess[] };

const date = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** Errors about the address itself belong beside the field; anything else, under the form. */
const FIELD_REASONS = new Set(['family_contact', 'access_full']);

export function ResidentDetailPage() {
  const { id = '' } = useParams();
  const { token, user } = useAuth();
  const { current } = useAccount();
  const location = useLocation();
  const saved = Boolean((location.state as { saved?: boolean } | null)?.saved);
  const [resident, setResident] = useState<Resident | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useDocumentTitle(resident ? resident.name : t('Patient', '利用者'));

  useEffect(() => {
    setLoadError('');
    void token()
      .then((tok) => api<Resident>(`/api/residents/${encodeURIComponent(id)}`, tok))
      .then(setResident)
      .catch((err: unknown) => setLoadError(err instanceof ApiError && err.status === 404
        ? t('This patient is not registered, or the link is out of date.', 'この利用者は登録されていないか、リンクが古くなっています。')
        : err instanceof Error ? err.message : t('Could not load this patient', 'この利用者を読み込めませんでした')));
  }, [id, token, attempt]);

  useEffect(() => {
    if (resident?.id === id && location.hash === '#daily-call-schedule') {
      document.getElementById('daily-call-schedule')?.scrollIntoView({ block: 'start' });
    }
  }, [resident?.id, id, location.hash]);

  const back = (
    <p className="back-link">
      <Link to="/staff/residents"><span aria-hidden="true">← </span>{t('Back to patients', '利用者一覧に戻る')}</Link>
    </p>
  );
  if (loadError) return <div className="stack page">{back}<LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} /></div>;
  if (!resident) return <div className="stack page">{back}<Loading layout="detail" label={t('Loading patient…', '利用者を読み込み中…')} /></div>;
  const canEdit = mayEditDetails(resident, user?.uid, current?.role);

  return (
    <div className="stack page">
      {back}
      <header className="page-header">
        <div className="resident-heading">
          <ResidentAvatar id={resident.id} name={resident.name} portrait={resident.portrait} />
          <div>
            <h1>{resident.name}</h1>
            <p className="meta">{[resident.preferredName, phoneDisplay(resident.phone), t(`daily call ${resident.callTime}`, `毎日の電話 ${resident.callTime}`)].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
      </header>
      {saved && <p className="notice-success" role="status">{t('Saved. The new details apply from the next call and the next alert.', '保存しました。新しい情報は次の電話と次の通知から反映されます。')}</p>}
      <div className="resident-detail">
        <DetailsCard resident={resident} uid={user?.uid} />
        <DailyCallSchedule key={resident.id} resident={resident} canEdit={canEdit} token={token} onSaved={setResident} />
        <ResidentConsentCard key={`consent-${resident.id}`} resident={resident} canEdit={canEdit} onSaved={setResident} />
        <Responsibility resident={resident} uid={user?.uid} onSaved={setResident} />
        <FamilyAccessCard resident={resident} uid={user?.uid} onSaved={(familyAccess) => setResident((previous) => previous && ({ ...previous, familyAccess }))} />
      </div>
    </div>
  );
}

/** What is on record and who gets contacted, with the way to change it for whoever may. */
function DetailsCard({ resident, uid }: { resident: Resident; uid?: string }) {
  const { current } = useAccount();
  const ownership = ownershipOf(resident, uid);
  const canEdit = mayEditDetails(resident, uid, current?.role);
  const who = resident.name;
  const v = resident.vulnerability;
  const staff = resident.staff;
  const family = resident.family;
  const phone = (n: string | undefined) => n && phoneDisplay(n);
  return (
    <section className="card stack details-card" aria-labelledby="details-heading">
      <div className="row details-head">
        <h2 id="details-heading">{t('Details and contacts', '基本情報と連絡先')}</h2>
        {canEdit && <Link className="button ghost" to={`/staff/residents/${encodeURIComponent(resident.id)}/edit`}>{t('Edit details', '情報を編集')}</Link>}
      </div>
      <dl className="person-context">
        <div>
          <dt>{t('Patient', '利用者')}</dt>
          <dd>{[resident.name, resident.preferredName && t(`called “${resident.preferredName}”`, `呼び名「${resident.preferredName}」`), phoneDisplay(resident.phone), t(`daily call ${resident.callTime}`, `毎日の電話 ${resident.callTime}`)].filter(Boolean).join(' · ')}</dd>
        </div>
        {v && (
          <div>
            <dt>{t('Circumstances', '生活状況')}</dt>
            <dd>
              {[v.livesAlone ? t('Lives alone', '一人暮らし') : t('Lives with others', '同居者あり'), v.hasCloseSupporter ? t('Has someone nearby', '近くに頼れる人がいる') : t('Nobody nearby', '近くに頼れる人がいない'), v.needsCare ? t('Needs care', '要介護') : t('No care needs recorded', '介護の必要は未記録'), ...v.chronicConditions].join(' · ')}
              {resident.householdNotes && <><br /><span className="meta">{resident.householdNotes}</span></>}
            </dd>
          </div>
        )}
        {staff && (
          <div>
            <dt>{t('Staff in charge', '担当スタッフ')}</dt>
            <dd>
              {[staff.name, phone(staff.phone) && t(`phone ${phone(staff.phone)}`, `電話 ${phone(staff.phone)}`), phone(staff.sms) && t(`texts ${phone(staff.sms)}`, `SMS ${phone(staff.sms)}`), staff.email].filter(Boolean).join(' · ')}
              {!resident.owner && <><br /><span className="meta">{t(`Alerts still go here until a staff member is assigned to ${who}.`, `${who} に担当スタッフが決まるまで、通知は引き続きここに届きます。`)}</span></>}
              {resident.owner && staff.uid !== resident.owner.uid && (
                <><br /><span className="meta">{t(`Typed in before staff were chosen from the team. It changes to ${ownerName(resident.owner)}’s numbers when they save them in their account.`, `担当者をチームから選ぶ仕組みになる前に入力された連絡先です。${ownerName(resident.owner)} が自分のアカウントに番号を保存すると、その番号に切り替わります。`)}</span></>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>{t('Family contact', '家族の連絡先')}</dt>
          <dd>{family ? [family.name, family.relationship, phone(family.sms), family.email].filter(Boolean).join(' · ') : t('None recorded', '未登録')}</dd>
        </div>
      </dl>
      {!canEdit && ownership === 'theirs' && <p className="meta">{t(`Only ${ownerName(resident.owner!)} or an admin can change ${who}’s details.`, `${who} の情報を変更できるのは ${ownerName(resident.owner!)} か管理者だけです。`)}</p>}
      {!canEdit && ownership === 'unassigned' && <p className="meta">{t(`Assign yourself to ${who} to change their details.`, `情報を変更するには、自分を ${who} の担当者にしてください。`)}</p>}
      {canEdit && ownership !== 'mine' && (
        <p className="meta">
          {getLang() === 'ja'
            ? `${ownership === 'theirs' ? `${who} の担当者は ${ownerName(resident.owner!)} です。` : `${who} にはまだ担当スタッフがいません。`}管理者として、情報と連絡先は変更できます。`
            : <>
              {ownership === 'theirs' ? `${ownerName(resident.owner!)} is responsible for ${who}.` : `No staff member is assigned to ${who} yet.`}
              {' '}As an admin you can still change their details and contacts.
            </>}
        </p>
      )}
    </section>
  );
}

function Responsibility({ resident, uid, onSaved }: { resident: Resident; uid?: string; onSaved: (r: Resident) => void }) {
  const { token } = useAuth();
  const { current } = useAccount();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ownership = ownershipOf(resident, uid);
  const who = resident.name;

  const change = async (method: 'POST' | 'DELETE') => {
    setBusy(true);
    setError('');
    try {
      onSaved(await api<Resident>(`/api/residents/${encodeURIComponent(resident.id)}/owner`, await token(), { method }));
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save that', '保存できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby="responsible-heading">
      <h2 id="responsible-heading">{t('Responsible staff member', '担当スタッフ')}</h2>
      {ownership === 'mine' && (
        <>
          <p>{t(
            `You have been responsible for ${who} since ${date(resident.owner!.since)}. Only you can change who in their family can see their calls; you and the admins can change their details.`,
            `${date(resident.owner!.since)} からあなたが ${who} の担当者です。ご家族のうち誰が通話を見られるかを変更できるのはあなただけです。情報はあなたと管理者が変更できます。`,
          )}</p>
          {!confirming && <p><button className="ghost" type="button" onClick={() => { setError(''); setConfirming(true); }}>{t('Hand over', '引き継ぐ')}</button></p>}
          {confirming && (
            <div className="stack confirm notice">
              <p>{t(
                `Hand ${who} over? They will be unassigned until another staff member is assigned to them. Family access stays as it is.`,
                `${who} を引き継ぎますか。ほかのスタッフが担当者になるまで、担当者なしになります。ご家族のアクセスはそのままです。`,
              )}</p>
              <div className="row">
                <button type="button" disabled={busy} onClick={() => void change('DELETE')}>{busy ? t('Handing over…', '引き継ぎ中…') : t(`Hand ${who} over`, `${who} を引き継ぐ`)}</button>
                <button className="ghost" type="button" disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel', 'キャンセル')}</button>
              </div>
            </div>
          )}
        </>
      )}
      {ownership === 'theirs' && (
        <p>
          {t(
            <>
              <strong>{ownerName(resident.owner!)}</strong> has been responsible for {who} since {date(resident.owner!.since)}.
              Ask them to make changes, or to hand {who} over to you.
            </>,
            <>
              {date(resident.owner!.since)} から <strong>{ownerName(resident.owner!)}</strong> が {who} の担当者です。
              変更を頼むか、{who} をあなたに引き継いでもらってください。
            </>,
          )}
        </p>
      )}
      {ownership === 'unassigned' && (
        <div className="stack notice notice-warning">
          <p role="status">{t(
            <><strong>No staff member is assigned to {who} yet.</strong> Assign yourself to manage their details and family access.</>,
            <><strong>{who} にはまだ担当スタッフがいません。</strong>自分を担当者にすると、情報とご家族のアクセスを管理できます。</>,
          )}</p>
          <p><button type="button" disabled={busy} onClick={() => void change('POST')}>{busy ? t('Saving…', '保存中…') : t('Assign to me', '自分を担当者にする')}</button></p>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {atLeast(current?.role, 'admin') && <AssignOwner resident={resident} onSaved={onSaved} />}
    </section>
  );
}

/** Admins decide who is responsible when the owner is away or has left, or to rebalance work. */
function AssignOwner({ resident, onSaved }: { resident: Resident; onSaved: (r: Resident) => void }) {
  const { token } = useAuth();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const who = resident.name;

  const start = async () => {
    setOpen(true);
    setError('');
    try {
      const res = await api<{ members: Member[] }>('/api/organization/members', await token());
      const active = res.members.filter((m) => m.status === 'active' && m.uid !== resident.owner?.uid);
      setMembers(active);
      setChoice(active.find((m) => m.canBeInCharge)?.uid ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not load the team', 'チームを読み込めませんでした'));
    }
  };

  const assign = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await api<Resident>(`/api/residents/${encodeURIComponent(resident.id)}/owner`, await token(), { method: 'PUT', body: JSON.stringify({ uid: choice }) }));
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not assign them', '担当者に設定できませんでした'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return <p><button type="button" className="subtle" onClick={() => void start()}>{t('Assign a staff member', '担当スタッフを設定')}</button></p>;
  }
  return (
    <form className="stack confirm notice" onSubmit={(e) => void assign(e)}>
      {!members && !error && <p className="meta">{t('Loading the team…', 'チームを読み込み中…')}</p>}
      {members && members.length === 0 && <p>{t('No other active staff members are available to assign.', '担当者に設定できるほかの有効なスタッフがいません。')}</p>}
      {members && members.length > 0 && (
        <label>
          {t(`Staff member for ${who}`, `${who} の担当スタッフ`)}
          <select value={choice} onChange={(e) => setChoice(e.target.value)}>
            {members.map((m) => (
              <option key={m.uid} value={m.uid} disabled={!m.canBeInCharge}>{memberLabel(m)}{m.canBeInCharge ? '' : t(' (no phone number yet)', '（電話番号未登録）')}</option>
            ))}
          </select>
        </label>
      )}
      {members && members.length > 0 && <p className="meta">{t(`The assigned staff member will receive alerts about ${who} using the contact details on their account.`, `担当スタッフには、そのアカウントの連絡先あてに ${who} についての通知が届きます。`)}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {members && members.length > 0 && <button type="submit" disabled={busy || !choice}>{busy ? t('Saving…', '保存中…') : t('Assign staff member', '担当スタッフに設定')}</button>}
        <button type="button" className="ghost" disabled={busy} onClick={() => setOpen(false)}>{t('Cancel', 'キャンセル')}</button>
      </div>
    </form>
  );
}

function FamilyAccessCard({ resident, uid, onSaved }: { resident: Resident; uid?: string; onSaved: (access: FamilyAccess[]) => void }) {
  const { token } = useAuth();
  const field = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const access = resident.familyAccess ?? [];
  const canChange = ownershipOf(resident, uid) === 'mine';
  const full = access.length >= FAMILY_ACCESS_MAX;
  const who = resident.name;
  const signInLink = `${window.location.origin}/family/login`;
  const contact = resident.family;

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setStatus('');
    const address = email.trim().toLowerCase();
    if (!field.current?.checkValidity() || !address) {
      setFieldError(t('Enter the email address the family member signs in with, like name@example.com.', 'ご家族がサインインに使うメールアドレスを、name@example.com のように入力してください。'));
      field.current?.focus();
      return;
    }
    setAdding(true);
    try {
      const result = await api<AccessResult>(`/api/residents/${encodeURIComponent(resident.id)}/family-access`, await token(), {
        method: 'POST',
        body: JSON.stringify({ email: address }),
      });
      onSaved(result.familyAccess);
      setEmail('');
      setStatus(result.outcome === 'added'
        ? t(
          `${address} can now see ${who}’s calls. Ask them to sign in at ${signInLink} with this address.`,
          `${address} が ${who} の通話を見られるようになりました。このアドレスで ${signInLink} からサインインするよう伝えてください。`,
        )
        : t(`${address} already has access.`, `${address} はすでにアクセスできます。`));
    } catch (err) {
      const reason = err instanceof ApiError ? (err.body as { reason?: string } | null)?.reason : undefined;
      const message = err instanceof Error ? err.message : t('Could not give access', 'アクセスを許可できませんでした');
      if (reason && FIELD_REASONS.has(reason)) {
        setFieldError(message);
        field.current?.focus();
      } else {
        setError(message);
      }
    } finally {
      setAdding(false);
    }
  };

  const remove = async (address: string) => {
    setRemoveBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await api<AccessResult>(
        `/api/residents/${encodeURIComponent(resident.id)}/family-access/${encodeURIComponent(address)}`,
        await token(),
        { method: 'DELETE' },
      );
      onSaved(result.familyAccess);
      setRemoving(null);
      setStatus(t(`${address} can no longer see ${who}’s calls.`, `${address} は ${who} の通話を見られなくなりました。`));
    } catch (err) {
      // Already gone, perhaps removed in another tab: the list should say so rather than offer it again.
      if (err instanceof ApiError && err.status === 404) {
        onSaved(access.filter((a) => a.email !== address));
        setRemoving(null);
        setStatus(t(`${address} no longer had access.`, `${address} はすでにアクセスできない状態でした。`));
      } else {
        setError(err instanceof Error ? err.message : t('Could not remove access', 'アクセスを削除できませんでした'));
      }
    } finally {
      setRemoveBusy(false);
    }
  };

  const copy = () => {
    void navigator.clipboard?.writeText(signInLink).then(() => setCopied(true), () => setCopied(false));
  };

  return (
    <section className="card stack" aria-labelledby="family-access-heading">
      <div>
        <h2 id="family-access-heading">{t('Family access', 'ご家族のアクセス')}</h2>
        <p className="meta">
          {t(
            `Family members sign in with the email address you add here and see ${who}’s daily-call summaries and alerts. They never see recordings or transcripts.`,
            `ご家族はここで追加したメールアドレスでサインインし、${who} の毎日の電話の要約と通知を見られます。録音や文字起こしは見られません。`,
          )}
        </p>
      </div>

      <dl className="person-context">
        <div>
          <dt>{t('Family contact', '家族の連絡先')} <span className="badge state-active">{t('Gets alerts', '通知あり')}</span></dt>
          <dd>
            {contact
              ? [contact.name, contact.relationship, contact.email, contact.sms && phoneDisplay(contact.sms)].filter(Boolean).join(' · ')
              : t('None recorded. Nobody is alerted besides the care team.', '未登録です。ケアチーム以外には通知されません。')}
          </dd>
        </div>
      </dl>

      <div className="stack">
        <h3 className="control-label">{t(`Can also see ${who}’s calls (${access.length} of ${FAMILY_ACCESS_MAX})`, `${who} の通話を見られるほかの人（${access.length} / ${FAMILY_ACCESS_MAX} 人）`)}</h3>
        {access.length === 0 && <p className="meta">{t('Nobody else yet.', 'まだいません。')}</p>}
        {access.length > 0 && (
          <ul className="access-list">
            {access.map((a) => (
              <li key={a.email}>
                <div className="access-row">
                  <div>
                    <p className="access-email">{a.email}</p>
                    <p className="meta">{t(`Added ${formatWhen(a.addedAt)}`, `${formatWhen(a.addedAt)} に追加`)}</p>
                  </div>
                  {canChange && removing !== a.email && (
                    <button className="ghost" type="button" disabled={removeBusy} aria-label={t(`Remove access for ${a.email}`, `${a.email} のアクセスを削除`)}
                      onClick={() => { setError(''); setRemoving(a.email); }}>{t('Remove', '削除')}</button>
                  )}
                </div>
                {removing === a.email && (
                  <div className="stack confirm notice">
                    <p>{t(`Remove ${a.email}? They will no longer be able to see ${who}’s calls.`, `${a.email} を削除しますか。${who} の通話を見られなくなります。`)}</p>
                    <div className="row">
                      <button type="button" disabled={removeBusy} onClick={() => void remove(a.email)}>{removeBusy ? t('Removing…', '削除中…') : t('Remove access', 'アクセスを削除')}</button>
                      <button className="ghost" type="button" disabled={removeBusy} onClick={() => setRemoving(null)}>{t('Cancel', 'キャンセル')}</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canChange && !full && (
        <form className="stack" noValidate onSubmit={(e) => void add(e)}>
          <label>{t('Family member’s email', 'ご家族のメールアドレス')}
            <span className="hint">{t('The address they sign in to Hachi with. They have to confirm it is theirs before they see anything.', 'Hachi へのサインインに使うアドレスです。内容を見る前に、本人のアドレスであることを確認してもらいます。')}</span>
            <input ref={field} type="email" name="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
              aria-required="true" maxLength={254} placeholder="name@example.com" value={email}
              aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? 'family-email-error' : undefined}
              onChange={(e) => { setEmail(e.target.value); setFieldError(''); setStatus(''); }} />
          </label>
          {fieldError && <p id="family-email-error" className="field-error">{fieldError}</p>}
          <div className="row form-actions">
            <button type="submit" disabled={adding}>{adding ? t('Giving access…', '許可しています…') : t('Give access', 'アクセスを許可')}</button>
          </div>
        </form>
      )}
      {canChange && full && <p className="meta">{t(`${FAMILY_ACCESS_MAX} family members can have access. Remove one to add someone else.`, `アクセスできるご家族は ${FAMILY_ACCESS_MAX} 人までです。別の人を追加するには、誰かを削除してください。`)}</p>}
      {!canChange && (
        <p className="meta">
          {resident.owner
            ? t(`Only ${ownerName(resident.owner)} can change who has access.`, `アクセスできる人を変更できるのは ${ownerName(resident.owner)} だけです。`)
            : t(`Assign yourself to ${who} to manage family access.`, `ご家族のアクセスを管理するには、自分を ${who} の担当者にしてください。`)}
        </p>
      )}

      <p className="notice-success" role="status">{status}</p>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="row">
        <span className="meta">{t('Family sign-in page: ', 'ご家族用サインインページ：')}<a href={signInLink}>{signInLink}</a></span>
        {'clipboard' in navigator && (
          <button className="subtle" type="button" onClick={copy}>{copied ? t('Link copied', 'リンクをコピーしました') : t('Copy link', 'リンクをコピー')}</button>
        )}
      </div>
    </section>
  );
}
