import { Link, useLocation } from 'react-router';
import { useAccount } from '../account';
import { t } from '../i18n';
import { atLeast } from '../orgs';
import '../styles/accounts.css';

/** The tabs of the team section: who works here, the organization itself, and what they did. */
export function TeamNav() {
  const { pathname } = useLocation();
  const { current } = useAccount();
  const tabs = [
    { to: '/staff/team', label: t('Team', 'チーム') },
    { to: '/staff/organization', label: t('Organization', '事業所') },
    ...(atLeast(current?.role, 'admin') ? [{ to: '/staff/activity', label: t('Activity', '操作履歴') }] : []),
  ];
  return (
    <nav className="subnav" aria-label={t('Team section', 'チームのメニュー')}>
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} aria-current={pathname === tab.to ? 'page' : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}
