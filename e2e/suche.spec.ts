import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      start() { w.r = this; }
      stop() { (this as any).onend?.(); }
      abort() {}
    };
    w.sprich = (transcript: string) => {
      w.r.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
      w.r.onend();
    };
  });
  await page.clock.setFixedTime(new Date('2026-12-28T10:15:00+01:00'));
  await page.goto('./');
  for (const text of ['Heute gab es Kaffee.', 'Grüße aus Müllheim, die Straße war lang.']) {
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    await page.keyboard.type(text);
    await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
    await expect(page.getByText('An diesem Tag steht noch nichts.')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Zurück zu heute' }).click();
  await page.getByRole('button', { name: 'Suche' }).click();
});

const treffer = (page: Page) => page.locator('.treffer li');

test('Text und Sprache finden denselben Eintrag, Antippen öffnet den Tag', async ({ page }) => {
  await expect(page.getByLabel('Suchwort', { exact: true })).toBeFocused();
  await page.keyboard.type('muellheim STRASSE');
  await expect(treffer(page)).toHaveCount(1);
  await expect(treffer(page)).toContainText('Sonntag, 27. Dezember 2026');
  await expect(treffer(page).locator('mark')).toHaveText(['Müllheim', 'Straße']);
  const getippt = await treffer(page).innerText();

  await page.getByRole('button', { name: 'Suchwort sprechen' }).click();
  await page.evaluate(() => (window as any).sprich('Müllheim Straße.'));
  await expect(page.getByLabel('Suchwort', { exact: true })).toHaveValue('Müllheim Straße');
  await expect(page.getByRole('button', { name: 'Suchwort sprechen' })).toBeVisible();
  expect(await treffer(page).innerText()).toBe(getippt);

  await treffer(page).getByRole('button').click();
  await expect(page.getByText('Gestern, Sonntag')).toBeVisible();
  await expect(page.getByPlaceholder('Hier schreiben …')).toHaveValue(/Müllheim/);
  // Zurück in der Suche ist die Trefferliste noch da.
  await page.getByRole('button', { name: 'Suche' }).click();
  await expect(treffer(page)).toHaveCount(1);
});

test('Zeitraum einschränken und nichts gefunden', async ({ page }) => {
  await page.getByLabel('Suchwort', { exact: true }).fill('e');
  await expect(page.getByRole('status', { name: 'Suchergebnis' })).toHaveText('2 Einträge gefunden');
  await page.getByLabel('Zeitraum').selectOption('Von … bis …');
  await page.getByLabel('Von', { exact: true }).fill('2026-12-28');
  await expect(treffer(page)).toHaveCount(1);
  await page.getByLabel('Zeitraum').selectOption('Letztes Jahr');
  await expect(page.getByText('Dazu wurde nichts gefunden.')).toBeVisible();
});

test('gelöschte Einträge werden nicht gefunden', async ({ page }) => {
  await page.getByRole('button', { name: 'Suche schließen' }).click();
  await page.getByRole('button', { name: 'Eintrag löschen' }).click();
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await page.getByRole('button', { name: 'Suche' }).click();
  await page.getByLabel('Suchwort', { exact: true }).fill('Kaffee');
  await expect(page.getByText('Dazu wurde nichts gefunden.')).toBeVisible();
});

test('gesprochene Kommandos sind in der Suche nur Suchwörter', async ({ page }) => {
  await page.getByRole('button', { name: 'Suchwort sprechen' }).click();
  await page.evaluate(() => (window as any).sprich('Eintrag löschen'));
  await expect(page.getByLabel('Suchwort', { exact: true })).toHaveValue('Eintrag löschen');
  await expect(page.getByText('Dazu wurde nichts gefunden.')).toBeVisible();
});

test('Suche passt auf schmale Handys', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByLabel('Suchwort', { exact: true }).fill('e');
  await page.getByLabel('Zeitraum').selectOption('Von … bis …');
  await expect(treffer(page)).toHaveCount(2);
  expect(await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
});
