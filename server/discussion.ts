import type { Query } from './postcards';
import { authorLimit } from '../shared/postcards';
import { replyLimit, type Reply } from '../shared/discussion';

export const discussionPath = /^\/api\/postcards\/([1-9]\d*)\/replies$/;
const json = (value: unknown, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
const select = `SELECT r.id, r.parent_id AS parentId, r.author, r.message, r.created_at AS createdAt,
  p.author AS parentAuthor, substr(p.message,1,70) AS parentMessage
  FROM postcard_replies r LEFT JOIN postcard_replies p ON p.id=r.parent_id AND p.card_id=r.card_id`;

export async function discussionApi(request: Request, query: Query, cardId: number) {
  if (!Number.isSafeInteger(cardId)) return json({error:'明信片不存在。'},404);
  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    const after = params.get('after'), before = params.get('before');
    const cursor = after ?? before;
    if ((after !== null && before !== null) || (cursor !== null && (!/^\d+$/.test(cursor) || !Number.isSafeInteger(Number(cursor))))) return json({error:'游标无效。'},400);
    const clause = after !== null ? 'AND r.id > ?' : before !== null ? 'AND r.id < ?' : '';
    const rows = await query<Reply>(`${select} WHERE r.card_id=? ${clause}
      ORDER BY r.id ${after === null ? 'DESC' : 'ASC'} LIMIT 41`, cursor === null ? [cardId] : [cardId,Number(cursor)]);
    return json({ replies: rows.slice(0,40), more: rows.length > 40 });
  }
  if (request.method !== 'POST') return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({error:'请使用回信表单。'},415);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({error:'请在本站回信。'},403);
  const reader = request.body?.getReader();
  if (!reader) return json({error:'请填写回信。'},400);
  const decoder = new TextDecoder();
  let bytes = 0, body = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.length;
    if (bytes > 4096) { await reader.cancel(); return json({error:'回信太长。'},413); }
    body += decoder.decode(chunk.value,{stream:true});
  }
  let draft;
  try { draft=JSON.parse(body+decoder.decode()); } catch { return json({error:'回信格式无效。'},400); }
  const message = typeof draft?.message === 'string' ? draft.message.trim() : '';
  const author = typeof draft?.author === 'string' ? draft.author.trim() : '';
  const parent = draft?.parentId ?? 0;
  if (!message || [...message].length>replyLimit || [...author].length>authorLimit || !Number.isSafeInteger(parent) || parent<0 ||
      typeof draft?.key !== 'string' || !/^[a-zA-Z0-9-]{20,64}$/.test(draft.key)) return json({error:'请检查回信内容和署名。'},400);
  const inserted = await query<{id:number}>(`INSERT INTO postcard_replies(card_id,parent_id,request_key,message,author,created_at)
    SELECT id,NULLIF(?,0),?,?,?,? FROM postcards WHERE id=? AND
    (?=0 OR EXISTS(SELECT 1 FROM postcard_replies WHERE card_id=? AND id=?))
    ON CONFLICT(request_key) DO NOTHING RETURNING id`,[parent,draft.key,message,author,Date.now(),cardId,parent,cardId,parent]);
  const [reply] = await query<Reply>(select+' WHERE r.card_id=? AND r.request_key=?',[cardId,draft.key]);
  if (!reply) return json({error:'找不到对应的明信片或回信。'},404);
  if (reply.message!==message || reply.author!==author || (reply.parentId??0)!==parent) return json({error:'这封回信已投递。'},409);
  return json(reply,inserted.length ? 201 : 200);
}
