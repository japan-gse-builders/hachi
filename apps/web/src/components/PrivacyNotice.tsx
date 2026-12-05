import { privacyNotice } from '../privacy';

/** Full details are available at enrollment and publicly, without a spoken recital. */
export function PrivacyNotice({ language = 'en' }: { language?: 'en' | 'ja' }) {
  const notice = privacyNotice(language);
  return (
    <div className="stack privacy-notice" lang={language}>
      <p>{notice.introduction}</p>
      {notice.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </section>
      ))}
      <p className="meta">{language === 'ja' ? `説明文の版 ${notice.version}` : `Notice version ${notice.version}`}</p>
    </div>
  );
}
