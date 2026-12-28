import { defineConfig, devices } from '@playwright/test';

// Getestet wird der fertige Build unter einem Unterpfad, genau wie auf GitHub Pages.
const adresse = 'http://localhost:4173/Tagebuch/';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: adresse, locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  projects: [{ name: 'handy', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    env: { BASE_PATH: '/Tagebuch/' },
    url: adresse,
    timeout: 120_000,
  },
});
