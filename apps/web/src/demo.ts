import { useEffect, useState } from 'react';
import { useAccount } from './account';
import { api } from './api';
import { useAuth } from './auth';
import { t } from './i18n';

/** A test phone a demo organization may ring, as `GET /api/demo-destinations` lists it: the number masked. */
export interface DemoDestinationOption {
  id: string;
  label: string;
  phone: string | null;
  email: string | null;
}

/** What a form sends for a chosen test phone; the API puts the number in its place. */
export const destinationValue = (id: string) => `dest:${id}`;

/** The demo organization's test phones; null while loading, and always null outside a demo organization. */
export function useDemoDestinations(): { demo: boolean; destinations: DemoDestinationOption[] | null; error: string } {
  const { token } = useAuth();
  const { current } = useAccount();
  const demo = current?.demo === true;
  const [destinations, setDestinations] = useState<DemoDestinationOption[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!demo) return;
    let live = true;
    void token()
      .then((tok) => api<{ destinations: DemoDestinationOption[] }>('/api/demo-destinations', tok))
      .then((res) => live && setDestinations(res.destinations))
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : t('Could not load the test phones', 'テスト用電話を読み込めませんでした')));
    return () => {
      live = false;
    };
  }, [demo, token]);

  return { demo, destinations: demo ? destinations : null, error };
}
