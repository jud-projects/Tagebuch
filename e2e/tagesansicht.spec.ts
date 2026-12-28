import { expect, test } from '@playwright/test';

const feld = 'Hier schreiben …';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T10:15:00+01:00'));
  await page.goto('./');
});

test('schreiben, automatisch speichern, nach Neuladen noch da', async ({ page }) => {
  await expect(page.getByText('Heute, Montag')).toBeVisible();
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await expect(page.getByPlaceholder(feld)).toBeFocused();
  await page.keyboard.type('Ein schöner Spaziergang.');
  // Sofort neu laden: Der Entwurf muss den Text retten.
  await page.reload();
  await expect(page.getByPlaceholder(feld)).toHaveValue('Ein schöner Spaziergang.');
  await expect(page.getByText('10:15 Uhr', { exact: true })).toBeVisible();
  await expect(page.locator('.karte input[type=time]')).toHaveCount(0);
  await expect(page.locator('.kartenknoepfe .knopf')).toHaveText([/Diktieren/, /Bilder/]);
  await expect(page.getByRole('status', { name: 'Speicherstatus' })).toHaveText('Auf diesem Gerät gespeichert');
});

test('rückwirkend schreiben und über den Kalender wiederfinden', async ({ page }) => {
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await expect(page.getByText('Gestern, Sonntag')).toBeVisible();
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Nachgetragen');
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(page.getByText('Wie war dein Tag?')).toBeVisible();
  await page.getByRole('button', { name: 'Kalender', exact: true }).click();
  await page.getByRole('button', { name: '27. Dezember 2026, mit Eintrag' }).click();
  await expect(page.getByPlaceholder(feld)).toHaveValue('Nachgetragen');
});

test('löschen nur mit Bestätigung', async ({ page }) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Vielleicht weg');
  await page.getByRole('button', { name: 'Eintrag löschen' }).click();
  await page.getByRole('button', { name: 'Behalten' }).click();
  await expect(page.getByPlaceholder(feld)).toHaveValue('Vielleicht weg');
  await page.getByRole('button', { name: 'Eintrag löschen' }).click();
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page.getByPlaceholder(feld)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Wie war dein Tag?')).toBeVisible();
});

test('zwei Fenster überschreiben sich nicht', async ({ page, context }) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Eins');
  const zweites = await context.newPage();
  await zweites.clock.setFixedTime(new Date('2026-12-28T10:16:00+01:00'));
  await zweites.goto('./');
  await zweites.getByPlaceholder(feld).fill('Eins und zwei');
  await expect(page.getByPlaceholder(feld)).toHaveValue('Eins und zwei');
});

test('startet und speichert offline', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Ohne Netz');
  await page.reload();
  await expect(page.getByPlaceholder(feld)).toHaveValue('Ohne Netz');
});

for (const breite of [320, 412]) {
  test(`nichts ragt über den Bildschirmrand (${breite} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 700 });
    await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
    await expect(page.getByRole('button', { name: 'Zurück zu heute' })).toBeVisible();
    // Fester Vergleichswert: innerWidth wächst in der Handy-Simulation mit zu breitem Inhalt mit.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(breite);
    await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(breite);
    // Auch innerhalb der Knöpfe darf keine Beschriftung abgeschnitten sein.
    const abgeschnitten = await page.locator('button.knopf').evaluateAll((k) => k.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent));
    expect(abgeschnitten).toEqual([]);
    await page.getByRole('button', { name: 'Kalender', exact: true }).click();
    const dialog = await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(dialog).toBeLessThanOrEqual(0);
  });
}
