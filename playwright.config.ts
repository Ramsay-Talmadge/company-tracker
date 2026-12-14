import { defineConfig } from '@playwright/test'

// End-to-end tests drive the real app in the installed Edge (no browser download).
// They start their own servers on their own ports, so a tracker the user has open is
// never touched, and DATA_FILE is blanked so the user's real data file is never opened.
const WEB_PORT = '5184'
const API_PORT = '8798'
// A second web server with another home area (tests/e2e/other-area.json), for other-area.spec.ts.
const OTHER_AREA_PORT = '5185'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    channel: 'msedge',
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
  },
  projects: [
    { name: 'nyc', testIgnore: /other-area/, use: { baseURL: `http://localhost:${WEB_PORT}` } },
    { name: 'other-area', testMatch: /other-area/, use: { baseURL: `http://localhost:${OTHER_AREA_PORT}` } },
  ],
  webServer: [
    {
      command: 'npx tsx server/index.ts',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_PORT, DATA_FILE: '' },
    },
    {
      command: 'npx vite',
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { WEB_PORT, API_PORT },
    },
    {
      command: 'npx vite',
      url: `http://localhost:${OTHER_AREA_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { WEB_PORT: OTHER_AREA_PORT, API_PORT, HOME_AREA_FILE: 'tests/e2e/other-area.json' },
    },
  ],
})
