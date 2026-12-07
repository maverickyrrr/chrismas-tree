import { useEffect, useState } from 'react';
import type { MeteorSky } from '../shared/meteors';

export type MeteorSchedule = Pick<MeteorSky, 'flights'> & { offset: number };

export function useMeteorSky(enabled: boolean) {
  const [sky, setSky] = useState<MeteorSchedule>({ flights: [], offset: 0 });
  useEffect(() => {
    if (!enabled) return;
    const lifetime = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const started = Date.now();
        const response = await fetch('/api/meteors', {
          cache: 'no-store', signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(6500)]),
        });
        if (!response.ok) return;
        const data: MeteorSky = await response.json();
        if (!lifetime.signal.aborted) setSky({ flights: data.flights, offset: data.now - (started + Date.now()) / 2 });
      } catch { /* Keep the received slots until the next refresh. */ }
      finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 7500);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      lifetime.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled]);
  return sky;
}
