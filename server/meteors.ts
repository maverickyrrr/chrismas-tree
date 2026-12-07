import {
  meteorDirections, meteorIntervalMs, meteorNameLimit, meteorTails,
  type Meteor, type MeteorSettings, type MeteorSky,
} from '../shared/meteors';
import type { Query } from './postcards';

export const meteorPath = '/api/meteors';
export const meteorOwnerPath = meteorPath + '/mine';
const names = ['冬夜来信', '银杉旅人', '长夜星火', '午夜铃声', '霜色微光', '北境余晖', '雪绒星河', '松枝回响'];
const columns = 'id, name, seed, tail, direction';
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function settings(request: Request): Promise<MeteorSettings | null> {
  const reader = request.body?.getReader();
  if (!reader || request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return null;
  const decoder = new TextDecoder();
  let bytes = 0, body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 1024) { await reader.cancel(); return null; }
    body += decoder.decode(value, { stream: true });
  }
  try {
    const draft = JSON.parse(body + decoder.decode()) as Partial<MeteorSettings> | null;
    const name = typeof draft?.name === 'string' ? draft.name.trim() : '';
    if (!name || [...name].length > meteorNameLimit || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) ||
      !draft?.tail || !meteorTails.includes(draft.tail) || !draft.direction || !meteorDirections.includes(draft.direction)) return null;
    return { name, tail: draft.tail, direction: draft.direction };
  } catch { return null; }
}

export async function meteorsApi(request: Request, query: Query, path: string) {
  if (path === meteorPath) {
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    const now = Date.now();
    const slot = Math.floor(now / meteorIntervalMs);
    // IDs are contiguous SQLite rowids. The roster for each slot closes one slot ahead.
    const rows = await query<Meteor & { slot: number }>(`
      WITH flights(slot) AS (VALUES (?), (?))
      SELECT flights.slot, meteors.id, name, seed, tail, direction FROM flights
      JOIN meteors ON meteors.id = 1 + flights.slot % (
        SELECT id FROM meteors WHERE created_at < (flights.slot - 1) * ? ORDER BY id DESC LIMIT 1
      )`, [slot, slot + 1, meteorIntervalMs]);
    const sky: MeteorSky = { now, flights: rows.map(({ slot, ...meteor }) => ({ slot, meteor })) };
    return json(sky);
  }

  // Sites supplies this scoped identity on the hosted Worker.
  const owner = request.headers.get('oai-authenticated-user-id');
  const mine = async (ownerId: string) =>
    (await query<Meteor>(`SELECT ${columns} FROM meteors WHERE owner_id = ?`, [ownerId]))[0] ?? null;
  if (request.method === 'GET') return json({ signedIn: Boolean(owner), meteor: owner ? await mine(owner) : null });
  if (request.method !== 'POST' && request.method !== 'PATCH') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST, PATCH' } });
  }
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(request.url).origin)) {
    return json({ error: '请在星空页面操作。' }, 403);
  }
  if (!owner) return json({ error: '请先登录，再抽取你的流星。' }, 401);

  if (request.method === 'POST') {
    for (let attempt = 0; attempt < 3; attempt++) {
      const [seed] = crypto.getRandomValues(new Uint32Array(1));
      const [meteor] = await query<Meteor>(`
        INSERT INTO meteors (owner_id, name, seed, tail, direction, created_at)
        VALUES (?, ?, ?, ?, 'alternate', ?)
        ON CONFLICT DO NOTHING RETURNING ${columns}`,
      [owner, names[seed % names.length], seed, meteorTails[seed % meteorTails.length], Date.now()]);
      if (meteor) return json(meteor, 201);
      const saved = await mine(owner);
      if (saved) return json(saved);
    }
    return json({ error: '这次没能抽到流星，请重试。' }, 503);
  }

  const draft = await settings(request);
  if (!draft) return json({ error: '请检查流星名称、拖尾和来向。' }, 400);
  const [meteor] = await query<Meteor>(`
    UPDATE meteors SET name = ?, tail = ?, direction = ? WHERE owner_id = ? RETURNING ${columns}`,
  [draft.name, draft.tail, draft.direction, owner]);
  return meteor ? json(meteor) : json({ error: '请先抽取一颗流星。' }, 404);
}
