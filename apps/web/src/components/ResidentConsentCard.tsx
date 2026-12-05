import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { formatWhen } from '../format';
import { getLang, t } from '../i18n';
import { ownerName } from '../ownership';
import { hasCallConsent, PRIVACY_NOTICE, type ConsentWithdrawal } from '../privacy';
import type { Resident } from '../types';
import { CallConsentField } from './CallConsentField';

type Choice = 'withdraw-calls' | 'withdraw-family' | 'allow-calls' | 'allow-family';

const ACTIONS: Record<Choice, [string, string]> = {
  'withdraw-calls': ['Withdraw call consent', '電話への同意を撤回'],
  'withdraw-family': ['Withdraw family sharing', 'ご家族との共有を撤回'],
  'allow-calls': ['Record call approval', '電話への同意を記録'],
  'allow-family': ['Record family sharing approval', 'ご家族との共有への同意を記録'],
};

const action = (choice: Choice) => t(...ACTIONS[choice]);

function LastWithdrawal({ withdrawal }: { withdrawal: ConsentWithdrawal }) {
  return (
    <p className="meta">
      {t(
        <>Last withdrawal by {withdrawal.name ?? withdrawal.by} on <time dateTime={withdrawal.at}>{formatWhen(withdrawal.at)} JST</time>.</>,
        <>前回の撤回：<time dateTime={withdrawal.at}>{formatWhen(withdrawal.at)}（日本時間）</time>、{withdrawal.name ?? withdrawal.by}</>,
      )}
    </p>
  );
}

export function ResidentConsentCard({ resident, canEdit, onSaved }: {
  resident: Resident;
  canEdit: boolean;
  onSaved: (resident: Resident) => void;
}) {
  const { token } = useAuth();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const calls = hasCallConsent(resident.callConsent);
  const family = resident.consent?.shareMood === true;

  const choose = (next: Choice) => {
    setChoice(next);
    setError('');
    setFeedback('');
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!choice || busy || !canEdit) return;
    const body = {
      'withdraw-calls': { withdrawCallConsent: true, callConsentRevision: resident.callConsent?.lastWithdrawal?.revision },
      'withdraw-family': { shareMood: false, familySharingRevision: resident.consent?.lastWithdrawal?.revision },
      'allow-calls': { callConsent: { accepted: true, noticeVersion: PRIVACY_NOTICE.version, revision: resident.callConsent?.lastWithdrawal?.revision } },
      'allow-family': { shareMood: true, familySharingRevision: resident.consent?.lastWithdrawal?.revision },
    }[choice];
    setBusy(true);
    setError('');
    try {
      const saved = await api<Resident>(`/api/residents/${encodeURIComponent(resident.id)}`, await token(), { method: 'PATCH', body: JSON.stringify(body) });
      onSaved(saved);
      setFeedback(choice.startsWith('withdraw') ? t('Withdrawal recorded.', '撤回を記録しました。') : t('Approval recorded.', '同意を記録しました。'));
      setChoice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save the consent choice.', '同意の内容を保存できませんでした。'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack resident-consent" aria-labelledby="resident-consent-heading">
      <h2 id="resident-consent-heading">{t('Consent', '同意')}</h2>
      <section className="stack stack-s" aria-labelledby="resident-call-consent">
        <h3 id="resident-call-consent">{t('Calls', '電話')}</h3>
        <p>{calls ? t('Approved', '同意済み') : resident.callConsent?.lastWithdrawal ? t('Withdrawn', '撤回済み') : t('Awaiting approval', '同意待ち')}</p>
        {resident.callConsent?.lastWithdrawal && <LastWithdrawal withdrawal={resident.callConsent.lastWithdrawal} />}
        {canEdit && !choice && <div><button type="button" className="ghost" onClick={() => choose(calls ? 'withdraw-calls' : 'allow-calls')}>
          {action(calls ? 'withdraw-calls' : 'allow-calls')}
        </button></div>}
      </section>
      <section className="stack stack-s" aria-labelledby="resident-family-consent">
        <h3 id="resident-family-consent">{t('Family updates', 'ご家族へのお知らせ')}</h3>
        <p>{family ? t('Approved', '同意済み') : resident.consent?.lastWithdrawal ? t('Withdrawn', '撤回済み') : resident.consent ? t('Declined', '同意なし') : t('Approval not recorded', '同意は未記録')}</p>
        <p className="meta">{t('Call summaries, mood and loneliness updates.', '通話の要約、気分や孤独感についてのお知らせ。')}</p>
        {resident.consent?.lastWithdrawal && <LastWithdrawal withdrawal={resident.consent.lastWithdrawal} />}
        {canEdit && !choice && <div><button type="button" className="ghost" onClick={() => choose(family ? 'withdraw-family' : 'allow-family')}>
          {action(family ? 'withdraw-family' : 'allow-family')}
        </button></div>}
      </section>
      {choice && (
        <form className="stack notice" onSubmit={(event) => void save(event)} aria-label={action(choice)}>
          {choice === 'withdraw-calls' && <p>{t('This stops new check-in calls, including scheduled calls and retries.', '予定済みの電話やかけ直しを含め、今後の安否確認の電話をすべて止めます。')}</p>}
          {choice === 'withdraw-family' && <p>{t('Family loses access to shared summaries and mood updates. Hachi will still send a basic alert in an emergency.', 'ご家族は共有された要約や気分のお知らせを見られなくなります。緊急時には、Hachi から最低限の通知は引き続き送られます。')}</p>}
          {choice === 'allow-calls' && <CallConsentField required renewal={Boolean(resident.callConsent?.lastWithdrawal)} />}
          {choice === 'allow-family' && (
            <label className="check"><input type="checkbox" required />{t('The patient agreed to share summaries, mood and loneliness updates with family.', '利用者本人が、要約や気分・孤独感についてのお知らせをご家族と共有することに同意しました。')}</label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" disabled={busy}>{busy ? t('Saving…', '保存中…') : action(choice)}</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setChoice(null)}>{t('Cancel', 'キャンセル')}</button>
          </div>
        </form>
      )}
      {feedback && <p className="notice-success" role="status">{feedback}</p>}
      {!canEdit && (
        <p className="meta">
          {getLang() === 'ja'
            ? resident.owner
              ? `同意の撤回や記録ができるのは ${ownerName(resident.owner)} か管理者だけです。${resident.preferredName || resident.name} から電話やご家族へのお知らせを止めてほしいと言われたら、${ownerName(resident.owner)} に伝えてください。`
              : `同意を撤回・記録するには、自分を ${resident.preferredName || resident.name} の担当者にしてください。`
            : resident.owner
              ? `Only ${ownerName(resident.owner)} or an admin can withdraw or record consent. If ${resident.preferredName || resident.name} asks you to stop calls or family updates, tell them.`
              : `Assign yourself to ${resident.preferredName || resident.name} to withdraw or record consent.`}
        </p>
      )}
    </section>
  );
}
