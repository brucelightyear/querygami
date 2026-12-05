import { defineConfig, devices } from '@playwright/test'

/**
 * Tests fonctionnels.
 * - Par défaut, démarre le backend (venv local) et le serveur Vite.
 * - STM_E2E_URL=http://localhost:8080 cible une instance existante (ex. Docker Compose).
 */
const external = process.env.STM_E2E_URL
const python = process.platform === 'win32' ? '..\\backend\\.venv\\Scripts\\python' : '../backend/.venv/bin/python'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: external ?? 'http://localhost:5173',
    viewport: { width: 1600, height: 900 },
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } }],
  webServer: external
    ? undefined
    : [
        {
          command: `${python} -m uvicorn app.main:app --port 8000`,
          cwd: '../backend',
          url: 'http://127.0.0.1:8000/health',
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command: 'npx vite --port 5173 --strictPort',
          url: 'http://localhost:5173',
          reuseExistingServer: true,
          timeout: 60_000,
        },
      ],
})
