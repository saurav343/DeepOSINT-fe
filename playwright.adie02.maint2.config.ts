import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'adie02-maint2.spec.ts',
  workers: 1,
  timeout: 120_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3114' },
  webServer: [
    {
      command: '..\\DeepOSINT-be\\.venv\\Scripts\\python.exe e2e/run_adie02_maint2_backend.py',
      url: 'http://127.0.0.1:18774/health/ready',
    },
    {
      command: 'npm.cmd run preview -- --host 127.0.0.1 --port 3114 --strictPort',
      url: 'http://127.0.0.1:3114',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18774' },
    },
  ],
})
