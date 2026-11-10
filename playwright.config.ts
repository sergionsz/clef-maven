import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const fakeWav = path.join(import.meta.dirname, 'e2e', '.tmp', 'a1-plucks.wav');

export default defineConfig({
  testDir: 'e2e',
  retries: process.env.CI ? 1 : 0,
  // Correct answers stay up 1.5 s, so a 20-note session takes about half a minute.
  timeout: 90_000,
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${fakeWav}`,
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
  ],
});
