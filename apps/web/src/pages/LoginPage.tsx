import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth';
import { SignInCard } from '../components/SignInCard';
import { Loading } from '../components/States';
import { t } from '../i18n';
import { signInRedirect } from '../signin';
import { useDocumentTitle } from '../title';

export function LoginPage() {
  useDocumentTitle(t('Staff sign in', 'スタッフのサインイン'));
  const { user, role, ready } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  if (!ready) return <Loading />;
  const onward = signInRedirect('staff', role, from);
  if (user && onward) return <Navigate to={onward} replace />;

  return (
    <SignInCard
      title={t('Staff sign in', 'スタッフのサインイン')}
      intro={t('Use the email your organization invited, or the one you set it up with.', '事業所から招待されたメールアドレス、または事業所を作成したときのメールアドレスを使ってください。')}
      notice={t(
        'New to Hachi? Continue with Google, or email yourself a sign-in link, to create an account. You can then set up your organization or join one you were invited to.',
        'Hachi を初めてお使いですか？ Google で続けるか、サインイン用リンクをメールで受け取ると、アカウントを作成できます。その後、事業所を作成するか、招待された事業所に参加できます。',
      )}
      footer={<p className="meta">{t(<>Family member? <Link to="/family/login">Sign in here</Link>.</>, <>ご家族の方は<Link to="/family/login">こちらからサインイン</Link>してください。</>)}</p>}
    />
  );
}
