import { defineConfig, devices } from '@playwright/test';

// Getestet wird der fertige Build unter einem Unterpfad, genau wie auf GitHub Pages.
const adresse = 'http://localhost:4173/Tagebuch/';

export default defineConfig({
  testDir: 'e2e',
  use: {
    // Ohne diese Vorgabe fragt die App beim ersten Start nach dem Speicherort.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'tagebuch.speicherort', value: 'geraet' }] }] },
    baseURL: adresse, locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  projects: [{ name: 'handy', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    env: { BASE_PATH: '/Tagebuch/', VITE_GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com' },
    url: adresse,
    timeout: 120_000,
  },
});
