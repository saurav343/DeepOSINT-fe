import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/adie02-models.spec.ts'],
  workers: 1,
  timeout: 65_000,
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:3104', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 3104 --strictPort',
      url: 'http://127.0.0.1:3104',
      env: { API_INTERNAL_URL: 'http://127.0.0.1:18768' },
    },
    {
      command: '..\\DeepOSINT-be\\.venv\\Scripts\\python.exe e2e/run_adie02_backend.py',
      url: 'http://127.0.0.1:18768/health/ready',
      timeout: 30_000,
    },
  ],
})

