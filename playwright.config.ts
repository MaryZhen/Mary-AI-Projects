import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:15173', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node scripts/e2e-backend.mjs', url: 'http://127.0.0.1:18080/api/health', reuseExistingServer: false },
    { command: 'npx vite --host 127.0.0.1 --port 15173 --strictPort', url: 'http://127.0.0.1:15173', reuseExistingServer: false,
      env: { BACKEND_PROXY: 'http://127.0.0.1:18080' } },
  ],
});
