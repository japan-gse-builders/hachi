import { useState } from 'react';
import { Link } from 'react-router';
import { privacyNotice } from '../privacy';
import { PrivacyNotice } from '../components/PrivacyNotice';
import { useDocumentTitle } from '../title';

export function PrivacyPage() {
  const [language, setLanguage] = useState<'en' | 'ja'>(() => (navigator.language.startsWith('ja') ? 'ja' : 'en'));
  const notice = privacyNotice(language);
  useDocumentTitle(notice.title);
  return (
    <article className="card stack narrow centered">
      <p className="row" role="group" aria-label="Language">
        <button type="button" className={language === 'ja' ? '' : 'ghost'} aria-pressed={language === 'ja'} lang="ja" onClick={() => setLanguage('ja')}>日本語</button>
        <button type="button" className={language === 'en' ? '' : 'ghost'} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
      </p>
      <h1 lang={language}>{notice.title}</h1>
      <PrivacyNotice language={language} />
      <p className="back-link"><Link to="/"><span aria-hidden="true">← </span>{language === 'ja' ? 'ハチに戻る' : 'Return to Hachi'}</Link></p>
    </article>
  );
}
