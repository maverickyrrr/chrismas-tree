import { postcardsApi, type Query } from './postcards';
import { discussionApi, discussionPath } from './discussion';
import { meteorOwnerPath, meteorPath, meteorsApi } from './meteors';
import { photoResponse, type PhotoStore } from './photos';
import { photoRoute } from '../shared/postcards';
import { handlesMusic, musicApi, type MusicRange, type MusicStore } from './music';

interface Bindings {
  DB: { prepare(sql: string): { bind(...values: (number | string)[]): { all<T>(): Promise<{ results: T[] }> } } };
  ASSETS: { fetch(request: Request): Promise<Response> };
  BUCKET: {
    put(key: string, value: Uint8Array, options: {httpMetadata:{contentType:string}}): Promise<unknown>;
    get(key: string, options?: { range: MusicRange }): Promise<{body: ReadableStream<Uint8Array>} | null>;
  };
  NOEL_MUSIC_ADMIN_EMAIL?: string;
}

export default {
  async fetch(request: Request, env: Bindings) {
    const path = new URL(request.url).pathname;
    const discussion = discussionPath.exec(path);
    const meteor = path === meteorPath || path === meteorOwnerPath;
    const music = handlesMusic(path);
    if (!music && !meteor && !discussion && path !== '/api/postcards' && !path.startsWith(photoRoute)) return env.ASSETS.fetch(request);
    const photos: PhotoStore = {
      async put(key, bytes) { await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } }); },
      async get(key) { return (await env.BUCKET.get(key))?.body ?? null; },
    };
    const query: Query = async <T>(sql: string, values: (number | string)[]) =>
      (await env.DB.prepare(sql).bind(...values).all<T>()).results;
    try {
      if (music) {
        const songs: MusicStore = {
          async put(key, bytes) { await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'audio/mpeg' } }); },
          async get(key, range) { return (await env.BUCKET.get(key, range ? { range } : undefined))?.body ?? null; },
        };
        return await musicApi(request, query, songs, env.NOEL_MUSIC_ADMIN_EMAIL);
      }
      if (meteor) return await meteorsApi(request, query, path);
      if (discussion) return await discussionApi(request, query, Number(discussion[1]));
      return path.startsWith(photoRoute) ? await photoResponse(request, photos) : await postcardsApi(request, query, photos);
    }
    catch { return Response.json({ error: music ? '音乐服务暂时无法连接。' : meteor ? '流星工坊暂时无法连接，请稍后再试。' : '邮局暂时无法连接，请稍后再试。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
  },
};
