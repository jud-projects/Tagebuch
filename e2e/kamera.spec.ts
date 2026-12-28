import { expect, test } from '@playwright/test';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  geolocation: { latitude: 47.8, longitude: 13.044 },
});

/** Die eingebaute Kamera öffnet sich über das Sprachkommando. */
const kommandoFoto = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'Kommando', exact: true }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.evaluate(() => (window as any).sprich('Mach ein Foto'));
};
const oeffneKamera = async (page: import('@playwright/test').Page) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      start() { w.r = this; setTimeout(() => (this as any).onstart?.(), 0); }
      stop() {}
      abort() {}
    };
    w.sprich = (transcript: string) => {
      w.r.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
      w.r.onend();
    };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Mit Foto');
  await kommandoFoto(page);
};
const nimmAuf = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'Foto aufnehmen' }).click();
  await expect(page.getByAltText('Aufgenommenes Foto')).toBeVisible();
};

test('Foto in der App aufnehmen, standardmäßig ohne Standort', async ({ page, context }) => {
  await context.grantPermissions(['camera', 'geolocation']);
  await page.addInitScript(() => {
    const echt = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = (...a) => { (window as any).gefragt = true; echt(...a); };
  });
  await oeffneKamera(page);
  await nimmAuf(page);
  await page.getByRole('button', { name: 'Noch einmal' }).click();
  await nimmAuf(page);
  await page.getByRole('button', { name: 'Foto verwenden' }).click();
  await expect(page.locator('.bilder img')).toHaveCount(1);
  await expect(page.locator('figcaption')).toHaveCount(1);
  await expect(page.locator('figcaption .ort')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).gefragt)).toBeUndefined();
  await page.reload();
  await expect(page.locator('.bilder img')).toHaveCount(1);
  await expect(page.getByPlaceholder('Hier schreiben …')).toHaveValue('Mit Foto');
});

test('Standort auf Wunsch: Ort steht unter dem Bild', async ({ page, context }) => {
  await context.grantPermissions(['camera', 'geolocation']);
  await oeffneKamera(page);
  await page.getByRole('button', { name: 'Ort notieren: aus' }).click();
  await nimmAuf(page);
  await page.getByRole('button', { name: 'Foto verwenden' }).click();
  await expect(page.locator('figcaption .ort')).toHaveText('Salzburg');
  // Die Wahl bleibt gemerkt.
  await kommandoFoto(page);
  await expect(page.getByRole('button', { name: 'Ort notieren: an' })).toBeVisible();
});

test('langsamer Standort hält das Foto nicht auf und überschreibt keinen eingetippten Ort', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok) => {
      (window as any).liefere = () => ok({ coords: { latitude: 47.8, longitude: 13.044 } } as GeolocationPosition);
    };
  });
  await oeffneKamera(page);
  await page.getByRole('button', { name: 'Ort notieren: aus' }).click();
  await nimmAuf(page);
  await page.getByRole('button', { name: 'Foto verwenden' }).click();
  await page.getByRole('button', { name: 'Bild 1 von 1 öffnen' }).click();
  await page.getByLabel('Aufnahmeort').fill('Bei Oma');
  await page.getByRole('button', { name: 'Bild schließen' }).click();
  await page.evaluate(() => (window as any).liefere());
  await page.waitForTimeout(800);
  await expect(page.locator('figcaption .ort')).toHaveText('Bei Oma');
});

test('gesperrte Kamera: verständliche Meldung und Ausweichweg', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await oeffneKamera(page);
  await expect(page.getByRole('alert')).toContainText('Die Kamera ist gesperrt');
  const ueberstand = await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(ueberstand).toBeLessThanOrEqual(0);
  const auswahl = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Kamera-App des Handys verwenden' }).click();
  await auswahl;
  await expect(page.getByPlaceholder('Hier schreiben …')).toHaveValue('Mit Foto');
});

test('nach dem Schließen ist die Kamera aus', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.addInitScript(() => {
    const echt = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const spuren: MediaStreamTrack[] = ((window as any).spuren = []);
    navigator.mediaDevices.getUserMedia = async (w) => { const s = await echt(w); spuren.push(...s.getTracks()); return s; };
  });
  await oeffneKamera(page);
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeEnabled();
  await page.getByRole('button', { name: 'Kamera wechseln' }).click();
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeEnabled();
  await page.getByRole('button', { name: 'Kamera schließen' }).click();
  const zustaende = await page.evaluate(() => (window as any).spuren.map((s: MediaStreamTrack) => s.readyState));
  expect(zustaende).toEqual(['ended', 'ended']);
});
