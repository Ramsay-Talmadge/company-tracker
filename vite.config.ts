import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import { defineConfig } from 'vite'

// Ports differ from the BD tracker's (5173 / 8787) so both apps can run at once. The
// local server (server/index.ts) runs on 8797; the browser only ever talks to /api.
// The tests override both ports (see playwright.config.ts).
const webPort = Number(process.env.WEB_PORT ?? 5183)
const apiPort = Number(process.env.API_PORT ?? 8797)

// The home area comes from home-area.json (src/lib/area.ts). HOME_AREA_FILE swaps in another
// file; the browser tests use it to check a second area.
const homeAreaFile = process.env.HOME_AREA_FILE

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __HOME_AREA__: homeAreaFile ? fs.readFileSync(homeAreaFile, 'utf8') : 'null' },
  server: {
    port: webPort,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${apiPort}` },
  },
})
