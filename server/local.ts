import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Connect, Plugin } from 'vite';
import { postcardsApi, type Query } from './postcards';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { maxPostBytes, photoRoute } from '../shared/postcards';
import { photoResponse, type PhotoStore } from './photos';

function install(middlewares: Connect.Server) {
  let db: DatabaseSync | undefined;
  const directory = process.env.NOEL_DATA_DIR || resolve('.noel-data');
  const photoDir = resolve(directory, 'photos');
  const photos: PhotoStore = {
    async put(key, data) {
      mkdirSync(photoDir, { recursive: true });
      const temp = resolve(photoDir, randomUUID() + '.tmp');
      await writeFile(temp, data);
      await rename(temp, resolve(photoDir, key));
    },
    async get(key) {
      try { return new Uint8Array(await readFile(resolve(photoDir, key))); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
    },
  };
  function database() {
    if (db) return db;
    mkdirSync(directory, { recursive: true });
    const connection = new DatabaseSync(resolve(directory, 'postcards.sqlite'));
    try {
      connection.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE');
      connection.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
      for (const file of readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) {
        if (connection.prepare('SELECT name FROM local_migrations WHERE name = ?').get(file)) continue;
        connection.exec(readFileSync(resolve('drizzle', file), 'utf8'));
        connection.prepare('INSERT INTO local_migrations VALUES (?)').run(file);
      }
      connection.exec('COMMIT');
      db = connection;
      return db;
    } catch (error) { connection.close(); throw error; }
  }
  middlewares.use(async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== '/api/postcards' && !url.pathname.startsWith(photoRoute)) return next();
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(name, value);
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > maxPostBytes) { res.writeHead(413); res.end(); return; }
        chunks.push(chunk);
      }
      const request = new Request(url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined });
      const query: Query = async <T>(sql: string, values: (string | number)[]) => database().prepare(sql).all(...values) as T[];
      const response = url.pathname.startsWith(photoRoute) ? await photoResponse(request, photos) : await postcardsApi(request, query, photos);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: '邮局暂时无法连接，请稍后再试。' }));
    }
  });
}
export const localPostcards: Plugin = {
  name: 'postcards-local-database',
  configureServer(server) { install(server.middlewares); },
  configurePreviewServer(server) { install(server.middlewares); },
};
