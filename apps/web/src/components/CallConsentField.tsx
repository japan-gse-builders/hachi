import { privacyNotice } from '../privacy';
import { PrivacyNotice } from './PrivacyNotice';

/** `language` is the language of the patient's calls, so the explanation is read in the language they will hear. */
export function CallConsentField({ required = false, renewal = false, language = 'en' }: { required?: boolean; renewal?: boolean; language?: 'en' | 'ja' }) {
  const notice = privacyNotice(language);
  return (
    <fieldset className="stack">
      <legend>{renewal ? 'Before restarting calls' : 'Before the first call'}</legend>
      <p>Read this short explanation to the patient and answer their questions. They can reply in their own words; they do not need to read a script aloud.</p>
      <blockquote lang={language}>{renewal ? notice.renewalPrompt : notice.firstUsePrompt}</blockquote>
      <p><strong>A brief reply is enough:</strong> <span lang={language}>“{notice.agreement}”</span></p>
      <details>
        <summary>Full privacy notice and support</summary>
        <PrivacyNotice language={language} />
      </details>
      <label className="check">
        <input type="checkbox" name="callConsent" required={required} />
        I explained Hachi and answered their questions. The patient explicitly agreed.
      </label>
      {!required && <p className="meta">Leave unticked if they have not agreed. You can save their details now; calls will wait for approval.</p>}
    </fieldset>
  );
}
