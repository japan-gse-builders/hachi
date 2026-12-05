import { t } from '../i18n';
import { privacyNotice } from '../privacy';

/** Full details are available at enrollment and publicly, without a spoken recital. */
export function PrivacyNotice() {
  const notice = privacyNotice();
  return (
    <div className="stack privacy-notice">
      <p>{notice.introduction}</p>
      {notice.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </section>
      ))}
      <p className="meta">{t('Notice version', 'お知らせの版')} {notice.version}</p>
    </div>
  );
}
