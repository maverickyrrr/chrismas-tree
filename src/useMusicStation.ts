import { useCallback, useEffect, useRef, useState } from 'react';
import { musicPath, type MusicStation } from '../shared/music';

export function useMusicStation() {
  const [station, setStation] = useState<{ data: MusicStation; offset: number } | null>(null);
  const latest = useRef(0);
  const refresh = useCallback(async (lifetime?: AbortSignal) => {
    if (document.hidden) return;
    const request = ++latest.current;
    try {
      const before = Date.now();
      const timeout = AbortSignal.timeout(4500);
      const response = await fetch(musicPath, { cache: 'no-store', signal: lifetime ? AbortSignal.any([lifetime, timeout]) : timeout });
      if (!response.ok) return;
      const data: MusicStation = await response.json();
      if (request === latest.current && !lifetime?.aborted) {
        setStation({ data, offset: data.now - (before + Date.now()) / 2 });
      }
    } catch { /* Keep the last shared track during a transient interruption. */ }
  }, []);

  useEffect(() => {
    const life = new AbortController();
    const update = () => void refresh(life.signal);
    update();
    const timer = window.setInterval(update, 5000);
    document.addEventListener('visibilitychange', update);
    return () => {
      life.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh]);
  return { station, refresh };
}
