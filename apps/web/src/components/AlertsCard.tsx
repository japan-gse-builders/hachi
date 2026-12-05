import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { t } from '../i18n';
import { enablePush, isStandalone, pushState, type PushState } from '../push';
import { LoadingCard } from './States';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

/** Nearly always shown at the foot of the family page, so it holds its place while the browser is asked what it supports. */
export function AlertsCard() {
  const { token } = useAuth();
  const [state, setState] = useState<PushState | null>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void pushState().then(setState, () => setState('unsupported'));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const turnOn = async () => {
    setBusy(true);
    setMessage('');
    try {
      const fcmToken = await enablePush();
      await api('/api/family/push-tokens', await token(), { method: 'POST', body: JSON.stringify({ token: fcmToken }) });
      setState('on');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('Could not turn on alerts', '通知をオンにできませんでした'));
      setState(await pushState().catch((): PushState => 'unsupported'));
    } finally {
      setBusy(false);
    }
  };

  if (state === null) return <LoadingCard label={t('Alerts on this phone', 'このスマートフォンへの通知')} action />;
  if (state === 'unconfigured') return null;

  return (
    <section className="card stack">
      <h2>{t('Alerts on this phone', 'このスマートフォンへの通知')}</h2>
      {state === 'on' && <p className="notice-success" role="status">{t('Alerts are on. Hachi will also text or email you if something urgent happens.', '通知はオンです。緊急のことがあれば、Hachi から SMS かメールでもお知らせします。')}</p>}
      {state === 'ready' && (
        <>
          <p>{t('Get an alert on this phone as soon as Hachi notices something urgent.', 'Hachi が緊急の変化に気づいたら、すぐにこのスマートフォンに通知が届きます。')}</p>
          <button type="button" onClick={() => void turnOn()} disabled={busy}>{busy ? t('Turning on…', 'オンにしています…') : t('Turn on alerts', '通知をオンにする')}</button>
        </>
      )}
      {state === 'needs-home-screen' && (
        <p>{t(
          <>On iPhone, first add Hachi to your home screen: tap the Share button, then <strong>Add to Home Screen</strong>. Open Hachi from the home screen to turn on alerts.</>,
          <>iPhone では、まず Hachi をホーム画面に追加してください。共有ボタンをタップし、<strong>ホーム画面に追加</strong>を選びます。ホーム画面から Hachi を開くと通知をオンにできます。</>,
        )}</p>
      )}
      {state === 'blocked' && <p>{t('Alerts are blocked for this site. Allow notifications for Hachi in your phone settings, then reload.', 'このサイトの通知はブロックされています。スマートフォンの設定で Hachi の通知を許可してから、再読み込みしてください。')}</p>}
      {state === 'unsupported' && <p className="meta">{t('This browser cannot show alerts. Hachi will text or email you instead.', 'このブラウザでは通知を表示できません。代わりに Hachi から SMS かメールでお知らせします。')}</p>}
      {install && !isStandalone() && (
        <button type="button" className="ghost" onClick={() => void install.prompt().then(() => setInstall(null))}>{t('Add Hachi to the home screen', 'Hachi をホーム画面に追加')}</button>
      )}
      {message && <p className="error" role="alert">{message}</p>}
    </section>
  );
}
