import { t } from '../i18n';
import { PRIVACY_NOTICE } from '../privacy';
import { PrivacyNotice } from './PrivacyNotice';

export function CallConsentField({ required = false, renewal = false }: { required?: boolean; renewal?: boolean }) {
  return (
    <fieldset className="stack">
      <legend>{renewal ? t('Before restarting calls', '電話を再開する前に') : t('Before the first call', '初回の電話の前に')}</legend>
      <p>{t(
        'Read this short explanation to the patient and answer their questions. They can reply in their own words; they do not need to read a script aloud.',
        'この短い説明を利用者に読み上げ、質問に答えてください。返事はご本人の言葉でかまいません。決まった文を読み上げてもらう必要はありません。',
      )}</p>
      <blockquote>{renewal
        ? t(
          'Hachi is an AI that calls daily. Calls are recorded and analyzed with Google Gemini to help your care team. Hachi may contact your care team and family in an emergency. Your decision about regular family updates is separate. Do you agree to restart calls?',
          'Hachi は毎日お電話する AI です。通話は録音され、ケアチームのお手伝いのために Google Gemini で解析されます。緊急時には、Hachi からケアチームやご家族に連絡することがあります。ご家族への定期的なお知らせについては、別にお決めいただきます。電話を再開してもよろしいですか。',
        )
        : t(
          PRIVACY_NOTICE.firstUsePrompt,
          'Hachi は毎日お電話する AI です。通話は録音され、ケアチームのお手伝いのために Google Gemini で解析されます。スタッフが内容を確認することがあり、ご家族には気分や孤独感を含む短い要約と、緊急時を含む通知が届きます。参加は任意です。いつでもケアチームに伝えて電話を止められます。よろしいですか。',
        )}</blockquote>
      <p><strong>{t('A brief reply is enough:', '短い返事で十分です：')}</strong>{t(' “', '「')}{t(PRIVACY_NOTICE.agreement, 'はい、同意します。')}{t('”', '」')}</p>
      <details>
        <summary>{t('Full privacy notice and support', 'プライバシーに関するお知らせ（全文）とお問い合わせ先')}</summary>
        <PrivacyNotice />
      </details>
      <label className="check">
        <input type="checkbox" name="callConsent" required={required} />
        {t(
          'I explained Hachi and answered their questions. The patient explicitly agreed.',
          'Hachi について説明し、質問に答えました。利用者本人がはっきりと同意しました。',
        )}
      </label>
      {!required && (
        <p className="meta">{t(
          'Leave unticked if they have not agreed. You can save their details now; calls will wait for approval.',
          '同意が得られていない場合はチェックしないでください。情報は今保存でき、電話は同意が得られるまで始まりません。',
        )}</p>
      )}
    </fieldset>
  );
}
