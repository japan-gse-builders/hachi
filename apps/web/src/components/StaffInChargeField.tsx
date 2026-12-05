import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../account';
import { api } from '../api';
import { useAuth } from '../auth';
import { phoneDisplay } from '../format';
import { getLang, t } from '../i18n';
import { atLeast, memberLabel, type Member } from '../orgs';
import type { Resident } from '../types';

/**
 * The staff member in charge is whoever is responsible for the patient, so it is always someone on
 * the team: picked from it when adding a patient (by an admin; others add patients for themselves),
 * and changed afterwards by changing who is responsible, never by typing a contact in.
 */
export function StaffInChargeField({ resident }: { resident?: Resident }) {
  return (
    <fieldset>
      <legend>{t('Staff in charge', '担当スタッフ')}</legend>
      {resident ? <CurrentStaff resident={resident} /> : <ChooseStaff />}
    </fieldset>
  );
}

function contactLine(c: { name?: string | null; phone?: string | null; sms?: string | null; email?: string | null }): string {
  return [c.name, c.phone && t(`phone ${phoneDisplay(c.phone)}`, `電話 ${phoneDisplay(c.phone)}`), c.sms && t(`texts ${phoneDisplay(c.sms)}`, `SMS ${phoneDisplay(c.sms)}`), c.email].filter(Boolean).join(' · ');
}

function CurrentStaff({ resident }: { resident: Resident }) {
  const who = resident.name;
  return (
    <>
      <p>{resident.staff ? contactLine(resident.staff) : t('Nobody yet.', 'まだいません。')}</p>
      {getLang() === 'ja' ? (
        <p className="meta">
          通知は {who} の担当スタッフに、そのアカウントに登録された番号あてに届きます。担当者を変えるには、
          <Link to={`/staff/residents/${encodeURIComponent(resident.id)}`}>担当スタッフ</Link>を変更してください。
        </p>
      ) : (
        <p className="meta">
          Alerts go to the staff member responsible for {who}, at the numbers on their account. To change who that is, change
          the <Link to={`/staff/residents/${encodeURIComponent(resident.id)}`}>responsible staff member</Link>.
        </p>
      )}
    </>
  );
}

function ChooseStaff() {
  const { token } = useAuth();
  const { me, current } = useAccount();
  const isAdmin = atLeast(current?.role, 'admin');
  const [members, setMembers] = useState<Member[] | null>(null);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    void token()
      .then((tok) => api<{ members: Member[] }>('/api/organization/members', tok))
      .then((res) => {
        if (!live) return;
        const active = res.members.filter((m) => m.status === 'active');
        setMembers(active);
        const self = active.find((m) => m.uid === me?.uid && m.canBeInCharge);
        setChoice((self ?? active.find((m) => m.canBeInCharge))?.uid ?? '');
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : t('Could not load the team', 'チームを読み込めませんでした')));
    return () => { live = false; };
  }, [isAdmin, token, me?.uid]);

  const addPhone = <Link to="/staff/account">{t('add your phone number in Your account', '「アカウント」で電話番号を登録してください')}</Link>;

  if (!isAdmin) {
    return me?.phone ? (
      <>
        <p>{t('You: ', 'あなた：')}{contactLine({ name: me.name, phone: me.phone, sms: me.sms, email: me.email })}</p>
        <p className="meta">{t('You will be responsible for this patient, and their alerts come to you. You can hand them over later.', 'あなたがこの利用者の担当者になり、通知はあなたに届きます。あとで引き継ぐこともできます。')}</p>
      </>
    ) : (
      <p className="notice notice-warning" role="status">{t(<>You will be in charge of this patient, so first {addPhone}. Alerts about them go to it.</>, <>あなたがこの利用者の担当者になるため、先に{addPhone}。この利用者についての通知はその番号に届きます。</>)}</p>
    );
  }

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!members) return <p className="meta">{t('Loading the team…', 'チームを読み込み中…')}</p>;
  const ready = members.filter((m) => m.canBeInCharge);
  return (
    <>
      <label>
        {t('Responsible staff member', '担当スタッフ')}
        <select name="staffUid" required value={choice} onChange={(e) => setChoice(e.target.value)}>
          {ready.length === 0 && <option value="">{t('Nobody on the team has a phone number yet', 'チームに電話番号を登録したメンバーがまだいません')}</option>}
          {members.map((m) => (
            <option key={m.uid} value={m.uid} disabled={!m.canBeInCharge}>
              {memberLabel(m)}{m.uid === me?.uid ? t(' (you)', '（あなた）') : ''}{m.canBeInCharge ? '' : t(' (no phone number yet)', '（電話番号未登録）')}
            </option>
          ))}
        </select>
      </label>
      <p className="meta">
        {t(
          'Only members of the team can be chosen. They become responsible for this patient, and alerts go to the phone, mobile and email on their account.',
          '選べるのはチームのメンバーだけです。選ばれたメンバーがこの利用者の担当者になり、通知はそのアカウントに登録された電話・携帯電話・メールに届きます。',
        )}
      </p>
      {!me?.phone && <p className="meta">{t(<>To choose yourself, {addPhone}.</>, <>自分を選ぶには、{addPhone}。</>)}</p>}
    </>
  );
}
