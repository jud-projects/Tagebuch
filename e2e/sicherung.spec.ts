import { expect, test, type Page } from '@playwright/test';

const feld = (page: Page) => page.getByPlaceholder('Hier schreiben …');
const einstellungen = (page: Page) => page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
const schreibe = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type(text);
};
const sichere = async (page: Page, pfad: string) => {
  await einstellungen(page);
  const laden = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sicherung erstellen' }).click();
  const datei = await laden;
  expect(datei.suggestedFilename()).toMatch(/^Tagebuch-Sicherung-\d{4}-\d\d-\d\d\.zip$/);
  await datei.saveAs(pfad);
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Einstellungen schließen' }).click();
};
const lies = async (page: Page, pfad: string) => {
  await einstellungen(page);
  await page.getByTestId('sicherung').setInputFiles(pfad);
};
const fertig = async (page: Page) => {
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Einstellungen schließen' }).click();
};

test.beforeEach(({ page }) => page.goto('./').then(() => {}));

test('Sicherung mit Bild auf leerem Gerät einlesen, danach neueren Stand ergänzen', async ({ page, browser, baseURL, storageState }, info) => {
  await schreibe(page, 'Mit Bild');
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 600;
    c.getContext('2d')!.fillRect(0, 0, 900, 600);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await page.getByTestId('galerie').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('.bilder img')).toHaveCount(1);
  const [eins, zwei] = [info.outputPath('1.zip'), info.outputPath('2.zip')];
  await sichere(page, eins);
  await feld(page).fill('Mit Bild und mehr Text');
  await sichere(page, zwei);

  const neu = await (await browser.newContext({ ...info.project.use, baseURL, storageState })).newPage();
  await neu.goto('./');
  await lies(neu, eins);
  await expect(neu.getByRole('dialog', { name: 'Sicherung' })).toContainText('Sie enthält 1 Eintrag');
  await neu.getByRole('button', { name: 'Einlesen', exact: true }).click();
  await expect(neu.getByText('1 Eintrag und 1 Bild übernommen.')).toBeVisible();
  await fertig(neu);
  await expect(feld(neu)).toHaveValue('Mit Bild');
  await expect(neu.locator('.bilder img')).toHaveCount(1);
  expect(await neu.locator('.bilder img').evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0);

  await lies(neu, zwei);
  await neu.getByRole('button', { name: 'Einlesen', exact: true }).click();
  await fertig(neu);
  await expect(feld(neu)).toHaveValue('Mit Bild und mehr Text');
  // Weiterschreiben und Neuladen funktionieren mit dem eingelesenen Stand.
  await feld(neu).fill('Weitergeschrieben');
  await neu.waitForTimeout(1500);
  await neu.reload();
  await expect(feld(neu)).toHaveValue('Weitergeschrieben');
  await neu.context().close();
});

test('Gelöschtes nur mit Häkchen zurückholen', async ({ page }, info) => {
  await schreibe(page, 'Wieder da');
  const zip = info.outputPath('s.zip');
  await sichere(page, zip);
  await page.getByRole('button', { name: /löschen/ }).first().click();
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(feld(page)).toHaveCount(0);
  await lies(page, zip);
  await page.getByLabel('Einen Eintrag zurückholen, den du gelöscht hast').check();
  await page.getByRole('button', { name: 'Einlesen', exact: true }).click();
  await fertig(page);
  await expect(feld(page)).toHaveValue('Wieder da');
});

test('fremde Datei wird verständlich abgelehnt', async ({ page }) => {
  await schreibe(page, 'Bleibt');
  await einstellungen(page);
  await page.getByTestId('sicherung').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('quatsch') });
  await expect(page.getByRole('alert')).toContainText('keine Tagebuch-Sicherung');
  await fertig(page);
  await expect(feld(page)).toHaveValue('Bleibt');
});

test('Sicherung klappt auch ohne Internet', async ({ page, context }, info) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await schreibe(page, 'Offline');
  await sichere(page, info.outputPath('o.zip'));
});
