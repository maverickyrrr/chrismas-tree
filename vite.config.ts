import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { localPostcards } from './server/local'

const assets = ['gesture.task', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_nosimd_internal.wasm']

export default defineConfig({
  build: { outDir: 'dist/client' },
  plugins: [react(), localPostcards, {
    name: 'compressed-gesture-assets',
    apply: 'build',
    generateBundle() {
      for (const asset of assets) {
        this.emitFile({type: 'asset', fileName: 'vision/' + asset + '.gz',
          source: gzipSync(readFileSync('public/vision/' + asset), {level: 6})})
      }
    }
  }],
})
