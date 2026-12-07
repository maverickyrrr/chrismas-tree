import { useState, type FormEvent } from 'react';
import { maxMusicBytes, musicAdminPath, type MusicStation } from '../shared/music';

export function MusicAdmin({ data, requested, onPublished }: {
  data: MusicStation | undefined;
  requested: boolean;
  onPublished: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  if (!data?.canAdmin && !requested) return null;

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get('audio');
    if (!(file instanceof File) || !file.size || file.size > maxMusicBytes || !/\.mp3$/i.test(file.name)) {
      setNote('请选择不超过 8 MB 的 MP3。');
      return;
    }
    setBusy(true);
    setNote('');
    try {
      const result = await fetch(musicAdminPath, { method: 'POST', body, signal: AbortSignal.timeout(40000) });
      if (!result.ok) {
        const response = await result.json().catch(() => null);
        throw Error(response?.error || '暂时无法发布，请重试。');
      }
      form.reset();
      setNote(result.status === 201 ? '已发布到公共播放。' : '这首曲目已经添加。');
      onPublished();
    } catch (error) { setNote((error as Error).name === 'TimeoutError' ? '上传超时，请重试确认。' : (error as Error).message); }
    finally { setBusy(false); }
  }

  return <details className="music-admin" open={requested || undefined}>
    <summary>音乐管理</summary>
    {data?.canAdmin ? <form onSubmit={publish} className="music-admin-form">
      <label>曲名<input name="title" maxLength={60} required disabled={busy} /></label>
      <label>演奏者<input name="artist" maxLength={48} disabled={busy} /></label>
      <label>MP3 · 最多 8 MB<input type="file" name="audio" accept="audio/mpeg,.mp3" required disabled={busy} /></label>
      <button type="submit" disabled={busy}>{busy ? '上传中…' : '上传并公开播放'}</button>
      {note && <p role="status">{note}</p>}
    </form> : data?.signedIn ? <p>此账号没有音乐管理权限。</p>
      : <p><a href="/signin-with-chatgpt?return_to=%2F%23music-admin" target="_top">登录管理员账号</a></p>}
  </details>;
}
