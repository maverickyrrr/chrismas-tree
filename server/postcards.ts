import { authorLimit, landscapes, maxPostBytes, messageLimit, type Postcard } from '../shared/postcards';
import { decodePhoto, type PhotoStore } from './photos';

export type Query = <T>(sql: string, values: (number | string)[]) => Promise<T[]>;
const columns = 'id, message, author, landscape, photo_key AS photoKey, created_at AS createdAt';
const pageSize = 24;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function postcardsApi(request: Request, query: Query, photos: PhotoStore) {
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const before = url.searchParams.get('before');
    const after = url.searchParams.get('after');
    const cursor = before ?? after;
    if ((before !== null && after !== null) || (cursor !== null && (!/^\d+$/.test(cursor) || !Number.isSafeInteger(Number(cursor))))) {
      return json({ error: '页码无效，请重新打开留言墙。' }, 400);
    }
    const clause = before !== null ? 'WHERE id < ?' : after !== null ? 'WHERE id > ?' : '';
    const rows = await query<Postcard>(
      `SELECT ${columns} FROM postcards ${clause} ORDER BY id ${after !== null ? 'ASC' : 'DESC'} LIMIT ?`,
      [...(cursor === null ? [] : [Number(cursor)]), pageSize + 1],
    );
    return json({ cards: rows.slice(0, pageSize), hasMore: rows.length > pageSize });
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: '请使用留言表单投递。' }, 415);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '请在本站投递。' }, 403);
  const reader = request.body?.getReader();
  if (!reader) return json({ error: '请写下留言。' }, 400);
  const decoder = new TextDecoder();
  let body = '', bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxPostBytes) { await reader.cancel(); return json({ error: '照片太大，请重新选取。' }, 413); }
    body += decoder.decode(value, { stream: true });
  }
  let draft;
  try { draft = JSON.parse(body + decoder.decode()); } catch { return json({ error: '明信片格式无效。' }, 400); }
  const message = typeof draft?.message === 'string' ? draft.message.trim() : '';
  const author = typeof draft?.author === 'string' ? draft.author.trim() : '';
  if (!message || [...message].length > messageLimit || [...author].length > authorLimit ||
    typeof draft?.landscape !== 'string' || !Object.hasOwn(landscapes, draft.landscape) ||
    typeof draft?.key !== 'string' || !/^[a-zA-Z0-9-]{20,64}$/.test(draft.key)) {
    return json({ error: '请检查留言、署名和所选风景。' }, 400);
  }
  let photoKey = '';
  if (draft.photo != null) {
    const data = decodePhoto(draft.photo);
    if (!data) return json({ error: '照片格式无效，请重新选择照片。' }, 400);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    photoKey = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') + '.jpg';
    // A retry uses the same immutable object. Publish the card only after the
    // photo is durable, so a reader never sees a half-uploaded attachment.
    await photos.put(photoKey, data);
  }
  const inserted = await query<Postcard>(
    `INSERT INTO postcards (request_key, message, author, landscape, photo_key, created_at)
     VALUES (?, ?, ?, ?, NULLIF(?, ''), ?) ON CONFLICT(request_key) DO NOTHING RETURNING ${columns}`,
    [draft.key, message, author, draft.landscape, photoKey, Date.now()],
  );
  if (inserted.length) return json(inserted[0], 201);
  const [saved] = await query<Postcard>(`SELECT ${columns} FROM postcards WHERE request_key = ?`, [draft.key]);
  if (saved && saved.message === message && saved.author === author && saved.landscape === draft.landscape && (saved.photoKey ?? '') === photoKey) return json(saved);
  return json({ error: '这张明信片已投递，请重新写一张。' }, 409);
}
