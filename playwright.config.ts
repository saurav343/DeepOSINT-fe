import { defineConfig, devices } from '@playwright/test'

const live = process.env.DATAMINE_E2E_LIVE === '1'
export default defineConfig({
  testDir: 'e2e',
  testIgnore: live ? [] : ['**/live.spec.ts', '**/phase8-live.spec.ts', '**/adie01-live.spec.ts'],
  workers: 1,
  timeout: 65_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3101', trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run dev -- --host 127.0.0.1 --port 3101 --strictPort', url: 'http://127.0.0.1:3101',
      env: { API_INTERNAL_URL: live ? 'http://127.0.0.1:18765' : 'http://127.0.0.1:18766' } },
    ...(live ? [{ command: 'node scripts/start-integration-backend.mjs', url: 'http://127.0.0.1:18765/health/ready', timeout: 30_000 }] : []),
  ],
})
