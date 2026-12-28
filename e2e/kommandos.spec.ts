import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

const feld = (page: Page) => page.getByPlaceholder('Hier schreiben …');
const datum = (page: Page) => page.locator('.datumzahl');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.laufend = 0;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      start() { w.r = this; w.laufend++; setTimeout(() => (this as any).onstart?.(), 0); }
      stop() { setTimeout(() => this.ende(), 0); }
      abort() { w.laufend--; }
      ende() { w.laufend--; (this as any).onend?.(); }
    };
    w.sprich = (transcript: string, ende = true) => {
      w.r.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
      if (ende) w.r.ende();
    };
  });
  await page.clock.setFixedTime(new Date('2026-12-28T10:15:00+01:00'));
  await page.goto('./');
});

const kommando = async (page: Page, satz: string) => {
  await page.getByRole('button', { name: 'Kommando', exact: true }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.evaluate((s) => (window as any).sprich(s), satz);
};
const schreibe = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type(text);
};

test('"Neuer Eintrag" legt an und beginnt sofort das Diktat', async ({ page }) => {
  await kommando(page, 'Neuer Eintrag');
  await expect(page.getByRole('button', { name: 'Diktat beenden' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Kommando erkannt' })).toHaveText('Neuer Eintrag');
  // Ab jetzt ist alles nur noch Text, auch wenn es wie ein Kommando klingt.
  await page.evaluate(() => (window as any).sprich('Eintrag löschen', false));
  await expect(feld(page)).toHaveValue('Eintrag löschen');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Diktat beenden' }).click();
  await expect(page.getByRole('button', { name: 'Diktat beenden' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).laufend)).toBe(0);
});

test('"Neuer Eintrag für gestern" wechselt den Tag', async ({ page }) => {
  await kommando(page, 'Neuer Eintrag für gestern');
  await expect(datum(page)).toHaveText('27. Dezember 2026');
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.evaluate(() => (window as any).sprich('nachgetragen', false));
  await expect(feld(page)).toHaveValue('Nachgetragen');
});

test('zwischen Tagen wechseln', async ({ page }) => {
  for (const [satz, erwartet] of [
    ['Zeig mir gestern', '27. Dezember 2026'], ['Vorheriger Tag', '26. Dezember 2026'], ['Nächster Tag', '27. Dezember 2026'],
    ['Zeig mir vorgestern', '26. Dezember 2026'], ['Zeig mir den 12. März 2025', '12. März 2025'], ['Zeig mir heute', '28. Dezember 2026'],
  ]) {
    await kommando(page, satz);
    await expect(datum(page)).toHaveText(erwartet);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('Suche und Kalender öffnen', async ({ page }) => {
  await schreibe(page, 'Unser Urlaub');
  await kommando(page, 'Finde Urlaub');
  await expect(page.getByLabel('Suchwort', { exact: true })).toHaveValue('Urlaub');
  await expect(page.getByLabel('Suchwort', { exact: true })).not.toBeFocused();
  await expect(page.locator('.treffer li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Suche schließen' }).click();
  await kommando(page, 'Öffne den Kalender');
  await expect(page.getByRole('dialog', { name: 'Kalender' })).toBeVisible();
});

test('Löschen immer erst nach Antippen, bei mehreren mit Auswahl', async ({ page }) => {
  await kommando(page, 'Eintrag löschen');
  await expect(page.getByText('An diesem Tag gibt es keinen Eintrag zum Löschen.')).toBeVisible();
  await schreibe(page, 'Erster');
  await kommando(page, 'Eintrag löschen');
  await expect(page.getByRole('dialog')).toContainText('Erster');
  await page.getByRole('button', { name: 'Behalten' }).click();
  await expect(feld(page)).toHaveValue('Erster');
  await schreibe(page, 'Zweiter');
  await kommando(page, 'Eintrag löschen');
  await page.getByRole('button', { name: '10:15 Erster' }).click();
  await expect(feld(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(feld(page)).toHaveCount(1);
  await expect(feld(page)).toHaveValue('Zweiter');
});

test('Bild hinzufügen mit großem Knopf, Foto machen öffnet die Kamera', async ({ page }) => {
  await schreibe(page, 'Mit Bild');
  await kommando(page, 'Bild hinzufügen');
  const auswahl = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Aus der Galerie' }).click();
  await auswahl;
  await kommando(page, 'Mach ein Foto');
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeEnabled();
});

test('Unverstandenes tut nichts und zeigt Beispiele', async ({ page }) => {
  await schreibe(page, 'Bleibt');
  await kommando(page, 'Banane mit Senf');
  await expect(page.getByRole('alert')).toContainText('„Banane mit Senf“ habe ich nicht verstanden');
  await expect(page.getByText('„Zeig mir gestern“')).toBeVisible();
  await page.getByRole('button', { name: 'Noch einmal sprechen' }).click();
  await page.evaluate(() => (window as any).sprich('Hilfe'));
  await expect(page.getByRole('heading', { name: 'Das kannst du sagen' })).toBeVisible();
  await page.getByRole('button', { name: 'Kommando schließen' }).click();
  await expect(feld(page)).toHaveValue('Bleibt');
});

test('hört nach dem Schließen nicht weiter zu', async ({ page }) => {
  await page.getByRole('button', { name: 'Kommando', exact: true }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.getByRole('button', { name: 'Kommando schließen' }).click();
  expect(await page.evaluate(() => (window as any).laufend)).toBe(0);
});

test('ein Auftrag läuft bei der Rückkehr zum Tag nicht noch einmal', async ({ page }) => {
  await schreibe(page, 'Da');
  await kommando(page, 'Bild hinzufügen');
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await expect(datum(page)).toHaveText('27. Dezember 2026');
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(feld(page)).toHaveValue('Da');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
