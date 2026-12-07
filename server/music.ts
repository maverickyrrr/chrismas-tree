import { maxMusicBytes, musicAdminPath, musicAudioPath, musicPath, type SharedTrack } from '../shared/music';
import type { Query } from './postcards';

export type MusicRange = { offset: number; length: number };
export type MusicStore = {
  put: (key: string, bytes: Uint8Array) => Promise<void>;
  get: (key: string, range?: MusicRange) => Promise<ReadableStream<Uint8Array> | Uint8Array | null>;
};

const keyPattern = /^[a-f0-9]{64}$/;
const columns = 'id, title, artist, started_at AS startedAt';
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const handlesMusic = (path: string) => path === musicPath || path === musicAdminPath || path.startsWith(musicAudioPath);

function audioRange(header: string, size: number): MusicRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const to = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(from) && Number.isSafeInteger(to) && from >= 0 && from <= to && to < size
    ? { offset: from, length: to - from + 1 } : null;
}

async function audioResponse(request: Request, query: Query, store: MusicStore, id: string) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  if (!keyPattern.test(id)) return new Response(null, { status: 404 });
  const [record] = await query<{ size: number }>('SELECT size FROM music_tracks WHERE id = ?', [id]);
  if (!record) return new Response(null, { status: 404 });
  const { size } = record;
  const requested = request.headers.get('range');
  const range = requested && audioRange(requested, size);
  if (requested && !range) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' } });
  const headers = new Headers({
    'Content-Type': 'audio/mpeg', 'Content-Length': String(range ? range.length : size), 'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400, immutable', 'X-Content-Type-Options': 'nosniff',
  });
  if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`);
  const body = request.method === 'HEAD' ? null : await store.get(`music/${id}.mp3`, range || undefined);
  if (request.method === 'GET' && !body) return new Response(null, { status: 404 });
  return new Response(body, { status: range ? 206 : 200, headers });
}

function hasMpegFrame(bytes: Uint8Array) {
  let offset = 0;
  if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    offset = 10 + ((bytes[6] & 127) << 21) + ((bytes[7] & 127) << 14) + ((bytes[8] & 127) << 7) + (bytes[9] & 127);
    if (bytes[5] & 16) offset += 10;
  }
  for (let i = offset; i < Math.min(offset + 4096, bytes.length - 3); i++) {
    const flags = bytes[i + 1];
    const bitrate = (bytes[i + 2] >> 4) & 15;
    if (bytes[i] === 255 && (flags & 224) === 224 && (flags & 24) !== 8 && (flags & 6) === 2 &&
      bitrate > 0 && bitrate < 15 && (bytes[i + 2] & 12) !== 12) return true;
  }
  return false;
}

export async function musicApi(request: Request, query: Query, store: MusicStore, adminEmail?: string) {
  const { pathname, origin } = new URL(request.url);
  if (pathname.startsWith(musicAudioPath)) return audioResponse(request, query, store, pathname.slice(musicAudioPath.length));
  const signedIn = !!request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const canAdmin = Boolean(signedIn && email && email === adminEmail?.trim().toLowerCase());

  if (pathname === musicPath && request.method === 'GET') {
    const tracks = await query<SharedTrack>(`SELECT ${columns} FROM music_tracks ORDER BY rowid DESC LIMIT 24`, []);
    return json({ now: Date.now(), tracks, signedIn, canAdmin });
  }
  if (pathname !== musicAdminPath || request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: pathname === musicAdminPath ? 'POST' : 'GET' } });
  }
  if (!canAdmin) return json({ error: '音乐上传仅供站点管理员使用。' }, 403);
  const requestOrigin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (requestOrigin && requestOrigin !== origin)) {
    return json({ error: '请在本站上传音乐。' }, 403);
  }
  const type = request.headers.get('content-type') || '';
  if (!type.startsWith('multipart/form-data;')) return json({ error: '请选择 MP3 文件。' }, 415);
  const maximum = maxMusicBytes + 16 * 1024;
  if (Number(request.headers.get('content-length')) > maximum) return json({ error: 'MP3 文件不能超过 8 MB。' }, 413);
  const reader = request.body?.getReader();
  if (!reader) return json({ error: '请选择 MP3 文件。' }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximum) {
      await reader.cancel();
      return json({ error: 'MP3 文件不能超过 8 MB。' }, 413);
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  const form = await new Response(body, { headers: { 'Content-Type': type } }).formData().catch(() => null);
  const file = form?.get('audio');
  const title = form?.get('title');
  const artist = form?.get('artist');
  const name = typeof title === 'string' ? title.trim() : '';
  const performer = typeof artist === 'string' ? artist.trim() : '';
  if (!name || [...name].length > 60 || [...performer].length > 48 || !file || typeof file === 'string' ||
    !/\.mp3$/i.test(file.name) || file.size < 256 || file.size > maxMusicBytes) {
    return json({ error: '请填写曲名并选择不超过 8 MB 的 MP3。' }, 400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasMpegFrame(bytes)) return json({ error: '无法识别这份 MP3 文件。' }, 400);

  const digest = async (value: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', value)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const id = await digest(new TextEncoder().encode(JSON.stringify([name, performer, await digest(bytes)])));
  const [existing] = await query<SharedTrack>(`SELECT ${columns} FROM music_tracks WHERE id = ?`, [id]);
  if (existing) return json(existing);
  // Publish the database row only after the content is durable.
  await store.put(`music/${id}.mp3`, bytes);
  const [added] = await query<SharedTrack>(`INSERT INTO music_tracks (id, title, artist, size, started_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING ${columns}`, [id, name, performer, bytes.length, Date.now()]);
  if (added) return json(added, 201);
  const [saved] = await query<SharedTrack>(`SELECT ${columns} FROM music_tracks WHERE id = ?`, [id]);
  return json(saved);
}
