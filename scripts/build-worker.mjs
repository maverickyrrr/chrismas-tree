import { cp, mkdir } from 'node:fs/promises';
import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
  build: { ssr: 'server/worker.ts', outDir: 'dist/server', rollupOptions: { output: { entryFileNames: 'index.js' } } },
});
await mkdir('dist/.openai', { recursive: true });
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
await cp('drizzle', 'dist/.openai/drizzle', { recursive: true });
