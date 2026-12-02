import { postcardsApi, type Query } from './postcards';
import { photoResponse, type PhotoStore } from './photos';
import { photoRoute } from '../shared/postcards';

interface Bindings {
  DB: { prepare(sql: string): { bind(...values: (number | string)[]): { all<T>(): Promise<{ results: T[] }> } } };
  ASSETS: { fetch(request: Request): Promise<Response> };
  BUCKET: {
    put(key: string, value: Uint8Array, options: {httpMetadata:{contentType:string}}): Promise<unknown>;
    get(key: string): Promise<{body: ReadableStream} | null>;
  };
}

export default {
  async fetch(request: Request, env: Bindings) {
    const path = new URL(request.url).pathname;
    if (path !== '/api/postcards' && !path.startsWith(photoRoute)) return env.ASSETS.fetch(request);
    const photos: PhotoStore = {
      async put(key, bytes) { await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } }); },
      async get(key) { return (await env.BUCKET.get(key))?.body ?? null; },
    };
    const query: Query = async <T>(sql: string, values: (number | string)[]) =>
      (await env.DB.prepare(sql).bind(...values).all<T>()).results;
    try { return path.startsWith(photoRoute) ? await photoResponse(request, photos) : await postcardsApi(request, query, photos); }
    catch { return Response.json({ error: '邮局暂时无法连接，请稍后再试。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
  },
};
