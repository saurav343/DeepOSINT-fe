import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/adie01-live.spec.ts'],
  workers: 1,
  timeout: 65_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3102', trace: 'retain-on-failure', acceptDownloads: true },
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 3102 --strictPort',
      url: 'http://127.0.0.1:3102',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18767' },
    },
    {
      command: '..\\DeepOSINT-be\\.venv\\Scripts\\python.exe e2e/run_adie01_backend.py',
      url: 'http://127.0.0.1:18767/health/ready',
      timeout: 30_000,
    },
  ],
})
