import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAccount } from '../account';
import { api } from '../api';
import { useAuth } from '../auth';
import { CallConsentField } from '../components/CallConsentField';
import { readResidentForm, ResidentFields } from '../components/ResidentFields';
import { t } from '../i18n';
import { PRIVACY_NOTICE } from '../privacy';
import { useDocumentTitle } from '../title';

export function ResidentPage() {
  useDocumentTitle(t('Add a patient', '利用者を追加'));
  const { token } = useAuth();
  const { current } = useAccount();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      ...readResidentForm(form),
      timeZone: current?.timeZone ?? 'Asia/Tokyo',
      ...(form.get('callConsent') === 'on' ? { callConsent: { accepted: true, noticeVersion: PRIVACY_NOTICE.version } } : {}),
    };
    setBusy(true);
    setError('');
    try {
      await api('/api/residents', await token(), { method: 'POST', body: JSON.stringify(body) });
      void navigate('/staff/residents', { state: { added: body.name } });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save this patient', 'この利用者を保存できませんでした'));
      // Everything typed stays in the form; only the message is new, so that is where focus goes.
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack page narrow">
      <p className="back-link"><Link to="/staff/residents"><span aria-hidden="true">← </span>{t('Back to patients', '利用者一覧に戻る')}</Link></p>
      {/* These are the resident's details, not the signed-in staff member's, so the browser should not fill them. */}
      <form className="card stack resident-form" autoComplete="off" onSubmit={(e) => void submit(e)}>
        <h1>{t('Add a patient', '利用者を追加')}</h1>
        <p className="meta">{t('Fields marked optional can be left empty. Phone numbers include the country code, such as +81 90 1234 5678.', '「任意」の欄は空欄のままでかまいません。電話番号は +81 90 1234 5678 のように国番号から入力してください。')}</p>
        <ResidentFields timeZone={current?.timeZone} />
        <CallConsentField />
        {error && <p ref={errorRef} className="error" role="alert" tabIndex={-1}>{error}</p>}
        <div className="row form-actions">
          <button type="submit" disabled={busy}>{busy ? t('Saving…', '保存中…') : t('Save patient', '利用者を保存')}</button>
        </div>
      </form>
    </div>
  );
}
