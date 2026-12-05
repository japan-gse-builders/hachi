import { Link } from 'react-router';
import { t } from '../i18n';
import { privacyNotice } from '../privacy';
import { PrivacyNotice } from '../components/PrivacyNotice';
import { useDocumentTitle } from '../title';

export function PrivacyPage() {
  const { title } = privacyNotice();
  useDocumentTitle(title);
  return (
    <article className="card stack narrow centered">
      <h1>{title}</h1>
      <PrivacyNotice />
      <p className="back-link"><Link to="/"><span aria-hidden="true">← </span>{t('Return to Hachi', 'Hachi に戻る')}</Link></p>
    </article>
  );
}
