import { useEffect, useState, type FormEvent } from 'react';
import {
  meteorNameLimit, meteorStyles, meteorTails,
  type Meteor, type MeteorAppearance, type MeteorDirection, type MeteorOwner, type MeteorSettings,
} from '../shared/meteors';
import './MeteorWorkshop.css';

const ownerUrl = '/api/meteors/mine';
const signInUrl = '/signin-with-chatgpt?return_to=%2F%23meteor-workshop';

export function MeteorWorkshop({ onPreview }: { onPreview: (meteor: MeteorAppearance) => void }) {
  const [expanded, setExpanded] = useState(() => location.hash === '#meteor-workshop');
  const [owner, setOwner] = useState<MeteorOwner | null>(null);
  const [draft, setDraft] = useState<MeteorSettings>({ name: '', direction: 'alternate', tail: 'aurora' });
  const [trialSeed] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState('');
  const mine = owner?.meteor;

  useEffect(() => {
    if (!expanded || owner) return;
    const lifetime = new AbortController();
    async function load() {
      setLoadFailed(false);
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]);
        const response = await fetch(ownerUrl, { signal });
        if (!response.ok) throw Error();
        const result: MeteorOwner = await response.json();
        if (lifetime.signal.aborted) return;
        if (result.meteor) setDraft(result.meteor);
        setOwner(result);
      } catch { if (!lifetime.signal.aborted) setLoadFailed(true); }
    }
    void load();
    return () => lifetime.abort();
  }, [expanded, owner, retry]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !owner?.signedIn) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(ownerUrl, mine ? {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
        signal: AbortSignal.timeout(8000),
      } : { method: 'POST', signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw Error(error?.error || '暂时无法保存，请重试。');
      }
      const meteor: Meteor = await response.json();
      setOwner({ signedIn: true, meteor });
      setDraft(meteor);
      setNotice(mine ? '已保存，之后的公共轮播会使用新设置。' : '抽到了！你的流星已加入公共轮播。');
      if (!mine) onPreview(meteor);
    } catch (error) {
      setNotice((error as Error).name === 'TimeoutError' ? '连接超时，请重试确认结果。' : (error as Error).message);
    } finally { setBusy(false); }
  }

  const changed = !mine || draft.name.trim() !== mine.name || draft.tail !== mine.tail || draft.direction !== mine.direction;
  return <details id="meteor-workshop" className="meteor-workshop" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>流星工坊</summary>
    <form onSubmit={save} className="meteor-workshop-panel" aria-label="流星工坊">
      {mine && <p className="meteor-workshop-number">流星编号 {String(mine.id).padStart(4, '0')}</p>}
      {mine && <>
        <label htmlFor="meteor-name">流星名称</label>
        <input id="meteor-name" value={draft.name} required disabled={busy}
          onChange={event => setDraft({ ...draft, name: Array.from(event.target.value).slice(0, meteorNameLimit).join('') })} />
      </>}
      <fieldset className="meteor-tail-picker" disabled={busy}>
        <legend>拖尾效果</legend>
        {meteorTails.map(tail => <label key={tail} title={meteorStyles[tail].detail}>
          <input type="radio" name="meteor-tail" value={tail} checked={draft.tail === tail}
            onChange={() => setDraft({ ...draft, tail })} />
          <span className={`meteor-swatch swatch-${tail}`} aria-hidden="true" />
          {meteorStyles[tail].label}
        </label>)}
      </fieldset>
      <label htmlFor="meteor-direction">发射方向</label>
      <select id="meteor-direction" value={draft.direction} disabled={busy}
        onChange={event => setDraft({ ...draft, direction: event.target.value as MeteorDirection })}>
        <option value="alternate">左右交替</option>
        <option value="left">向左下</option>
        <option value="right">向右下</option>
      </select>
      <div className="meteor-workshop-actions">
        <button type="button" onClick={() => {
          onPreview({ ...draft, name: draft.name.trim() || '流星试飞', seed: mine?.seed ?? trialSeed });
          setNotice('试飞已安排，仅在这个页面播放。');
        }}>试飞</button>
        {owner?.signedIn && <button type="submit" disabled={busy || !changed || (!!mine && !draft.name.trim())}>
          {busy ? '保存中…' : mine ? '保存设置' : '抽取流星'}
        </button>}
        {owner && !owner.signedIn && <a href={signInUrl} target="_top">登录后抽取</a>}
        {loadFailed && <button type="button" onClick={() => setRetry(value => value + 1)}>重试连接</button>}
      </div>
      <p role="status">{notice || (loadFailed ? '暂时无法获取流星，请重试。'
        : !owner ? '正在连接工坊…'
        : mine ? '已加入公共星空，每轮飞过一颗。' : '每个账号可抽取一颗，抽到后加入公共星空。')}</p>
    </form>
  </details>;
}
