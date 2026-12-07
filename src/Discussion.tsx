import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { authorLimit } from '../shared/postcards';
import { replyLimit, type Reply, type ReplyPage } from '../shared/discussion';
import './Discussion.css';

const timeLabel = new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});

export function Discussion({ cardId, onWall }: { cardId: number; onWall: () => void }) {
  const endpoint = '/api/postcards/'+cardId+'/replies';
  const [items,setItems] = useState<Reply[]>([]);
  const [loaded,setLoaded] = useState(false);
  const [offline,setOffline] = useState(false);
  const [more,setMore] = useState(false);
  const [olderBusy,setOlderBusy] = useState(false);
  const [target,setTarget] = useState<Reply|null>(null);
  const [message,setMessage] = useState('');
  const [author,setAuthor] = useState('');
  const [sending,setSending] = useState(false);
  const [notice,setNotice] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);
  const attempt = useRef({body:'',key:''});
  const merge = useCallback((incoming: Reply[]) => {
    if (!incoming.length) return;
    setItems(previous => {
      const map = new Map(previous.map(item=>[item.id,item]));
      for (const item of incoming) map.set(item.id,item);
      return [...map.values()].sort((a,b)=>a.id-b.id);
    });
  },[]);
  const read = useCallback(async (query: string, signal: AbortSignal): Promise<ReplyPage> => {
    const response = await fetch(endpoint+query,{cache:'no-store',signal});
    if (!response.ok) throw Error();
    return response.json();
  },[endpoint]);
  useEffect(() => {
    const lifetime = new AbortController();
    let cursor: number | null = null, busy = false;
    async function sync() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        let catchUp: boolean;
        do {
          const first = cursor === null;
          const page = await read(first ? '' : '?after='+cursor,AbortSignal.any([lifetime.signal,AbortSignal.timeout(12000)]));
          if (lifetime.signal.aborted) return;
          merge(page.replies);
          if (first) setMore(page.more);
          cursor = Math.max(cursor ?? 0,...page.replies.map(r=>r.id));
          catchUp = !first && page.more;
        } while (catchUp && !document.hidden);
        setLoaded(true); setOffline(false);
      } catch { if (!lifetime.signal.aborted) setOffline(true); }
      finally { busy=false; }
    }
    void sync();
    const timer=window.setInterval(sync,3000);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('focus',sync);
    return () => { lifetime.abort(); clearInterval(timer); document.removeEventListener('visibilitychange',sync); window.removeEventListener('focus',sync); };
  },[read,merge]);
  async function earlier() {
    if (olderBusy || !items.length) return;
    setOlderBusy(true);
    try { const page=await read('?before='+items[0].id,AbortSignal.timeout(12000)); merge(page.replies); setMore(page.more); }
    catch { setNotice('之前的回信暂时无法加载，请重试。'); }
    finally { setOlderBusy(false); }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !message.trim()) return;
    pending.current=true; setSending(true); setNotice('');
    const draft={message:message.trim(),author:author.trim(),parentId:target?.id??null};
    const body=JSON.stringify(draft);
    if (body!==attempt.current.body) attempt.current={body,key:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')};
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...draft,key:attempt.current.key}),signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw Error();
      merge([await response.json()]); setMessage(''); setTarget(null); attempt.current.body=''; setNotice('回信已寄出。');
    } catch { setNotice('投递尚未确认，文字已保留，请重试。'); }
    finally { pending.current=false; setSending(false); }
  }
  return <section className="discussion" aria-labelledby="discussion-heading">
    <div className="discussion-heading"><h3 id="discussion-heading">明信片下的回信</h3>
      <small role="status">{offline ? '连接中断，正在重试' : loaded ? '自动更新中' : '正在收取…'}</small></div>
    {more && <button className="mail-link" disabled={olderBusy} onClick={earlier}>查看更早的回信</button>}
    {loaded && !items.length && <p className="reply-empty">还没有回信，来和寄信人打个招呼吧。</p>}
    <ol className="reply-list">{items.map(item=><li key={item.id}>
      <div className="reply-by"><strong>{item.author || '匿名'}</strong><time dateTime={new Date(item.createdAt).toISOString()}>{timeLabel.format(item.createdAt)}</time></div>
      {item.parentId !== null && <blockquote>回复 {item.parentAuthor || '匿名'} · {item.parentMessage}</blockquote>}
      <p>{item.message}</p>
      <button className="mail-link" disabled={sending} onClick={()=>{setTarget(item); setNotice(''); input.current?.focus();}}>回复</button>
    </li>)}</ol>
    <form onSubmit={send} className="reply-form">
      <label htmlFor="reply-text">{target ? '回复 '+(target.author || '匿名') : '写回信'}</label>
      {target && <div className="reply-target"><span>{target.message}</span><button className="mail-link" type="button" disabled={sending} onClick={()=>setTarget(null)}>取消回复</button></div>}
      <textarea id="reply-text" ref={input} rows={2} required disabled={sending} value={message} placeholder="写下你想说的话…"
        onChange={e=>setMessage(Array.from(e.target.value).slice(0,replyLimit).join(''))}/>
      <div className="reply-actions">
        <label>署名<input placeholder="匿名" disabled={sending} value={author}
          onChange={e=>setAuthor(Array.from(e.target.value).slice(0,authorLimit).join(''))}/></label>
        <div className="reply-buttons">
          <button type="button" className="mail-submit reply-back" disabled={sending} onClick={onWall}>回到留言墙</button>
          <button type="submit" className="mail-submit" disabled={sending || !message.trim()}>{sending ? '投递中…' : '寄出回信'}</button>
        </div>
      </div>
      {notice && <p className="reply-notice" role="status">{notice}</p>}
    </form>
  </section>;
}
