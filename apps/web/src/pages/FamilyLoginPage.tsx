import { Link, Navigate } from 'react-router';
import { useAuth } from '../auth';
import { SignInCard } from '../components/SignInCard';
import { Loading } from '../components/States';
import { t } from '../i18n';
import { signInRedirect } from '../signin';
import { useDocumentTitle } from '../title';

export function FamilyLoginPage() {
  useDocumentTitle(t('Family sign in', 'ご家族のサインイン'));
  const { user, role, ready } = useAuth();
  if (!ready) return <Loading />;
  const onward = signInRedirect('family', role);
  if (user && onward) return <Navigate to={onward} replace />;

  return (
    <SignInCard
      title={t('Family sign in', 'ご家族のサインイン')}
      intro={t('Use the email address the care team has for you.', 'ケアチームに登録されているメールアドレスをお使いください。')}
      notice={user ? t('You are signed in as care staff. Signing in here replaces that session.', 'ケアスタッフとしてサインインしています。ここでサインインすると、そのセッションは終了します。') : undefined}
      footer={<p className="meta">{t(<>Care staff? <Link to="/staff/login">Sign in here</Link>.</>, <>ケアスタッフの方は<Link to="/staff/login">こちらからサインイン</Link>してください。</>)}</p>}
    />
  );
}
