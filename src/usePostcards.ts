import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardPage, Postcard } from '../shared/postcards';

async function readPage(search: string, signal?: AbortSignal): Promise<CardPage> {
  const response = await fetch('/api/postcards' + search, { cache: 'no-store', signal });
  if (!response.ok) throw Error();
  return response.json();
}

export function usePostcards() {
  const [cards, setCards] = useState<Postcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const oldest = useRef(0);
  const newest = useRef<number | null>(null);
  const busyOlder = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const merge = useCallback((incoming: Postcard[]) => {
    if (!incoming.length) return;
    setCards(previous => {
      const merged = new Map(previous.map(card => [card.id, card]));
      incoming.forEach(card => merged.set(card.id, card));
      return [...merged.values()].sort((a, b) => b.id - a.id);
    });
  }, []);
  useEffect(() => {
    let busy = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        if (newest.current === null) {
          const page = await readPage('', controller.signal);
          merge(page.cards);
          newest.current = page.cards[0]?.id ?? 0;
          oldest.current = page.cards.at(-1)?.id ?? 0;
          setMore(page.hasMore);
        } else {
          let page;
          do {
            page = await readPage('?after=' + newest.current, controller.signal);
            merge(page.cards);
            if (page.cards.length) newest.current = page.cards[page.cards.length - 1].id;
          } while (page.hasMore && !document.hidden);
        }
        setError('');
      } catch {
        if (!controller.signal.aborted) setError('留言墙暂时连不上，稍后可以重试。');
      } finally {
        busy = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    refreshRef.current = refresh;
    void refresh();
    const timer = window.setInterval(refresh, 12000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [merge]);
  async function loadOlder() {
    if (!more || busyOlder.current) return;
    busyOlder.current = true;
    setLoadingOlder(true);
    try {
      const page = await readPage('?before=' + oldest.current);
      merge(page.cards);
      oldest.current = page.cards.at(-1)?.id ?? oldest.current;
      setMore(page.hasMore);
      setError('');
    } catch { setError('之前的明信片加载失败，请再次点击加载。'); }
    finally { busyOlder.current = false; setLoadingOlder(false); }
  }
  return { cards, loading, error, more, loadingOlder, loadOlder, merge, refresh: () => refreshRef.current() };
}
