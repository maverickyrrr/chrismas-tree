import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authorLimit, landscapes, landscapeKeys, messageLimit, postcardPicture, type Landscape, type Postcard } from '../shared/postcards';
import { preparePhoto } from './preparePhoto';
import type { usePostcards } from './usePostcards';
import './PostOffice.css';
import { Discussion } from './Discussion';

export type MailView = 'write' | 'wall' | 'read';
const dateLabel = (time: number) => new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(time);

function Picture({ scene }: { scene: { title: string; image: string; place: string } }) {
  return <figure className="mail-picture">
    <img src={scene.image} alt={scene.title} />
    <figcaption>{scene.place && <span>{scene.place}</span>}<strong>{scene.title}</strong></figcaption>
    <span className="paper-stamp" aria-hidden="true">✴</span>
  </figure>;
}

type Props = {
  view: MailView | null; selected: Postcard | null; feed: ReturnType<typeof usePostcards>;
  onClose: () => void; onWrite: () => void; onWall: () => void; onRead: (card: Postcard) => void;
  origin: {x:number; y:number};
};

export function PostOffice({ view, selected, feed, onClose, onWrite, onWall, onRead, origin }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [landscape, setLandscape] = useState<Landscape>(() => landscapeKeys[Math.floor(Math.random()*landscapeKeys.length)]);
  const bag = useRef<Landscape[]>([]);
  const [photo, setPhoto] = useState('');
  const [processing, setProcessing] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const filePicker = useRef<HTMLInputElement>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number>();
  function exitTo(action: () => void) {
    if (closing || pending.current) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => { setClosing(false); action(); },
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 120 : 440);
  }
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  function shuffle() {
    let choices = bag.current.filter(key => key !== landscape);
    if (!choices.length) choices = landscapeKeys.filter(key => key !== landscape);
    const pick = choices.splice(Math.floor(Math.random()*choices.length),1)[0];
    bag.current = choices;
    setLandscape(pick); setPhoto(''); setPhotoError('');
  }
  async function chooseFile(file?: File) {
    if (!file) return;
    setProcessing(true); setPhotoError('');
    try { setPhoto(await preparePhoto(file)); }
    catch (error) { setPhotoError((error as Error).message); }
    finally { setProcessing(false); }
  }
  const [message, setMessage] = useState('');
  const [author, setAuthor] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [justSent, setJustSent] = useState(0);
  const pending = useRef(false);
  const previousAttempt = useRef({ body: '', key: '' });
  const count = [...message].length;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (view) {
      node.style.setProperty('--from-x', (origin.x-innerWidth/2)+'px');
      node.style.setProperty('--from-y', (origin.y-innerHeight/2)+'px');
      if (!node.open) node.showModal();
      node.scrollTop = 0;
      title.current?.focus({ preventScroll: true });
    } else if (node.open) node.close();
  }, [view, selected?.id, origin]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!message.trim() || count > messageLimit || pending.current || processing || closing) return;
    pending.current = true;
    setSending(true);
    setSendError('');
    const draft = { message: message.trim(), author: author.trim(), landscape, photo: photo || null };
    const body = JSON.stringify(draft);
    if (previousAttempt.current.body !== body) {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      previousAttempt.current = { body, key };
    }
    try {
      const response = await fetch('/api/postcards', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, key: previousAttempt.current.key }),
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) { const feedback = await response.json().catch(() => null); throw Error(feedback?.error || '投递尚未确认，文字和照片已保留。请重试。'); }
      const card: Postcard = await response.json();
      feed.merge([card]);
      setMessage(''); setAuthor(''); previousAttempt.current.body = '';
      setJustSent(card.id);
      shuffle();
      onRead(card);
    } catch (error) { setSendError(error instanceof TypeError || (error as Error).name === 'TimeoutError' ? '投递尚未确认，文字和照片已保留。请重试。' : (error as Error).message); }
    finally { pending.current = false; setSending(false); }
  }
  const heading = view === 'wall' ? '留言墙' : view === 'write' ? '写一张明信片' : '树上的明信片';
  return <dialog ref={dialog} className={'post-office mode-' + view + (closing ? ' mail-leaving' : '')} aria-labelledby="mail-title"
    onCancel={event => { event.preventDefault(); exitTo(onClose); }}
    onClick={event => { if (event.target === dialog.current && !pending.current) {
      const bounds = dialog.current.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) exitTo(onClose);
    } }}>
    <div className="mail-bar"><span className="mail-mark"><i aria-hidden="true">✴</i> NOËL POST</span>
      <button type="button" className="mail-close" onClick={() => exitTo(onClose)} disabled={sending} aria-label="关闭并返回圣诞树">×</button></div>
    <div className="mail-page" key={view}>
    <div className="mail-heading"><h2 id="mail-title" ref={title} tabIndex={-1}>{heading}</h2>
      {view === 'wall' && <button className="mail-link" disabled={closing} onClick={onWrite}>写留言</button>}
      {view === 'write' && <button className="mail-link" disabled={sending} onClick={onWall}>查看留言墙</button>}
    </div>
    {view === 'write' && <form onSubmit={send}>
      <div className="postcard-paper">
        <Picture scene={photo ? {image: photo, title: '我的风景', place: ''} : landscapes[landscape]} />
        <div className="paper-writing">
          <fieldset disabled={sending || processing} className="landscape-picker"><legend>明信片风景</legend>
            <select aria-label="选择明信片风景" value={photo ? 'own' : landscape} onChange={e => { setLandscape(e.target.value as Landscape); setPhoto(''); setPhotoError(''); }}>
              {photo && <option disabled value="own">我的风景</option>}
              {landscapeKeys.map(key => <option key={key} value={key}>{landscapes[key].title}</option>)}
            </select>
            <button type="button" onClick={shuffle}>随机换一张</button>
            <button type="button" onClick={() => filePicker.current?.click()}>{processing ? '处理照片…' : photo ? '更换照片' : '上传风景照'}</button>
            <input ref={filePicker} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="上传自己的风景照片"
              onChange={e => { const file=e.target.files?.[0]; e.target.value=''; void chooseFile(file); }} />
          </fieldset>
          <p className="photo-note" role="status">{photoError || 'JPG、PNG 或 WebP，最多 20 MB，照片将居中裁成横版。'}</p>
          <label htmlFor="wish-text">你的留言 <small>{count} / {messageLimit}</small></label>
          <textarea id="wish-text" rows={3} required disabled={sending} placeholder="今年冬天，你想对谁说些什么？"
            value={message} onChange={e => setMessage(Array.from(e.target.value).slice(0, messageLimit).join(''))} />
          <label className="signature">署名<input value={author} disabled={sending} placeholder="匿名"
            onChange={e => setAuthor(Array.from(e.target.value).slice(0, authorLimit).join(''))} /></label>
        </div>
      </div>
      <div className="mail-footer"><span role="status">{sendError || '投递后，所有访客都能读到这张卡。'}</span>
        <button className="mail-submit" disabled={sending || processing || !message.trim()}>{sending ? '正在投递…' : '挂到树上'}</button></div>
    </form>}
    {view === 'read' && selected && <>
      <article className="postcard-paper"><Picture scene={postcardPicture(selected)} />
        <div className="paper-writing read-writing"><p>{selected.message}</p>
          <footer><span>{dateLabel(selected.createdAt)}</span><strong>{selected.author || '匿名'}</strong></footer>
        </div>
      </article>
      {justSent === selected.id && <div className="mail-footer"><span role="status">你的明信片已挂上圣诞树。</span></div>}
      <Discussion key={selected.id} cardId={selected.id} onWall={onWall}/>
    </>}
    {view === 'wall' && <>
      {feed.error && <div className="wall-status" role="status">{feed.error} <button className="mail-link" onClick={feed.refresh}>重试</button></div>}
      {feed.loading && !feed.cards.length && <p className="wall-status" role="status">正在收取明信片…</p>}
      {!feed.loading && !feed.error && !feed.cards.length && <div className="wall-empty">
        <Picture scene={landscapes.alpine} /><p>树下还没有来信。</p><button className="mail-link" disabled={closing} onClick={onWrite}>寄出第一张明信片</button></div>}
      <div className="wall-grid">{feed.cards.map(card => <button key={card.id} className="wall-card" onClick={() => onRead(card)}>
        <img src={postcardPicture(card).image} loading="lazy" alt={postcardPicture(card).title} />
        <span className="wall-message">{card.message}</span><span className="wall-credit">{card.author || '匿名'} · {dateLabel(card.createdAt)}</span>
      </button>)}</div>
      {feed.more && <button className="mail-link load-older" disabled={feed.loadingOlder} onClick={feed.loadOlder}>{feed.loadingOlder ? '正在加载…' : '加载更早的明信片'}</button>}
    </>}
    </div></dialog>;
}
