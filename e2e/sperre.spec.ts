import { expect, test, type Page } from '@playwright/test';

const feld = (page: Page) => page.getByPlaceholder('Hier schreiben …');
const sperrbild = (page: Page) => page.getByRole('dialog', { name: 'Tagebuch gesperrt' });
const einstellungen = (page: Page) => page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
const zu = (page: Page) => page.getByRole('button', { name: 'Einstellungen schließen' }).click();
const pin = async (page: Page, zahl: string) => {
  await sperrbild(page).getByLabel('PIN', { exact: true }).fill(zahl);
  await sperrbild(page).getByRole('button', { name: 'Entsperren', exact: true }).click();
};
const sichtbar = (page: Page, wert: 'hidden' | 'visible') =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, wert);

async function richteEin(page: Page): Promise<string> {
  await einstellungen(page);
  await page.getByRole('button', { name: 'Sperre einrichten' }).click();
  await page.getByLabel('Neue PIN', { exact: true }).fill('4711');
  await page.getByLabel('Neue PIN wiederholen').fill('4711');
  await page.getByRole('button', { name: 'Weiter' }).click();
  const code = (await page.locator('.codeanzeige').textContent())!;
  await expect(page.getByRole('button', { name: 'Sperre einschalten' })).toBeDisabled();
  await page.getByLabel('Ich habe den Code aufgeschrieben').check();
  await page.getByRole('button', { name: 'Sperre einschalten' }).click();
  await expect(page.getByRole('button', { name: 'Jetzt sperren' })).toBeVisible();
  return code;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type('Mein Geheimnis');
});

test('nach Neustart gesperrt, ohne Inhalt, mit PIN wieder offen', async ({ page }) => {
  await richteEin(page);
  await zu(page);
  await page.reload();
  await expect(sperrbild(page)).toBeVisible();
  expect(await page.content()).not.toContain('Geheimnis');
  await expect(feld(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(sperrbild(page)).toBeVisible();
  await pin(page, '0000');
  await expect(page.getByRole('alert')).toContainText('Die PIN stimmt nicht');
  await pin(page, '4711');
  await expect(feld(page)).toHaveValue('Mein Geheimnis');
});

test('nach drei Fehlversuchen muss man warten', async ({ page }) => {
  await richteEin(page);
  await page.getByRole('button', { name: 'Jetzt sperren' }).click();
  for (let i = 0; i < 3; i++) await pin(page, '0000');
  await expect(page.getByRole('alert')).toContainText('Nächster Versuch in');
  await expect(sperrbild(page).getByRole('button', { name: 'Entsperren', exact: true })).toBeDisabled();
});

test('sofort sperren sichert den Text und verdeckt offene Fenster', async ({ page }) => {
  await richteEin(page);
  await page.getByLabel('Sofort').check();
  await zu(page);
  await feld(page).fill('Mitten im Satz');
  await page.getByRole('button', { name: 'Kalender', exact: true }).click();
  await sichtbar(page, 'hidden');
  await expect(page.getByText('Mitten im Satz')).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Kalender' })).toBeHidden();
  await sichtbar(page, 'visible');
  await expect(sperrbild(page)).toBeVisible();
  await expect(feld(page)).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Kalender' })).toBeHidden();
  await pin(page, '4711');
  await expect(page.getByRole('dialog', { name: 'Kalender' })).toBeVisible();
  await page.reload();
  await pin(page, '4711');
  await expect(feld(page)).toHaveValue('Mitten im Satz');
});

test('beim Verlassen ist auch ein offenes Fenster sofort verdeckt', async ({ page }) => {
  await richteEin(page);
  await zu(page);
  await page.getByRole('button', { name: 'Kalender', exact: true }).click();
  await sichtbar(page, 'hidden');
  await expect(sperrbild(page)).toHaveCount(0);
  await expect(page.locator('dialog.kalender')).toBeHidden();
  await expect(feld(page)).toBeHidden();
  await sichtbar(page, 'visible');
  await expect(page.locator('dialog.kalender')).toBeVisible();
});

test('Bild aus der Galerie geht bei sofortiger Sperre nicht verloren', async ({ page }) => {
  await richteEin(page);
  await page.getByLabel('Sofort').check();
  await zu(page);
  const wahl = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Bilder', exact: true }).click();
  const auswahl = await wahl;
  await sichtbar(page, 'hidden');
  await sichtbar(page, 'visible');
  await expect(sperrbild(page)).toHaveCount(0);
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 50;
    return c.toDataURL('image/png').split(',')[1];
  });
  await auswahl.setFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('.bilder img')).toHaveCount(1);
});

test('vergessene PIN: mit Code hinein, ohne Code erst nach 24 Stunden', async ({ page }) => {
  const code = await richteEin(page);
  await zu(page);
  await page.reload();
  await page.getByRole('button', { name: 'PIN vergessen?' }).click();
  await expect(page.getByRole('button', { name: /mit Google anmelden/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ohne Code: 24 Stunden warten' }).click();
  await expect(page.getByText('in 24 Stunden hier aufheben')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sperre jetzt aufheben' })).toHaveCount(0);
  await page.getByLabel('Wiederherstellungscode').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Code prüfen' }).click();
  await page.getByRole('button', { name: 'Tagebuch öffnen' }).click();
  await expect(feld(page)).toHaveValue('Mein Geheimnis');
  await page.reload();
  await expect(feld(page)).toHaveValue('Mein Geheimnis');
});

test('Hinweis, wenn jemand die Sperre aufheben wollte', async ({ page }) => {
  await richteEin(page);
  await zu(page);
  await page.reload();
  await page.getByRole('button', { name: 'PIN vergessen?' }).click();
  await page.getByRole('button', { name: 'Ohne Code: 24 Stunden warten' }).click();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await pin(page, '4711');
  await expect(page.getByText('Jemand wollte die Sperre aufheben')).toBeVisible();
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await expect(feld(page)).toBeVisible();
});

test('PIN ändern und ausschalten nur mit bisheriger PIN', async ({ page }) => {
  await richteEin(page);
  await page.getByRole('button', { name: 'PIN ändern' }).click();
  await page.getByLabel('Bisherige PIN').fill('1111');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('alert')).toContainText('stimmt nicht');
  await page.getByLabel('Bisherige PIN').fill('4711');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Neue PIN', { exact: true }).fill('98765');
  await page.getByLabel('Neue PIN wiederholen').fill('98765');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Sperre ausschalten' }).click();
  await page.getByLabel('Bisherige PIN').fill('98765');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('button', { name: 'Sperre einrichten' })).toBeVisible();
});

test('Fingerabdruck entsperrt, die PIN bleibt möglich', async ({ page }) => {
  const c = await page.context().newCDPSession(page);
  await c.send('WebAuthn.enable');
  const { authenticatorId } = await c.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await richteEin(page);
  await page.getByLabel(/Fingerabdruck verwenden/).click();
  await expect(page.getByLabel(/Fingerabdruck verwenden/)).toBeChecked();
  await zu(page);
  await page.reload();
  await expect(feld(page)).toHaveValue('Mein Geheimnis');
  // Falscher Finger: nur noch mit PIN.
  await c.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await page.reload();
  await expect(sperrbild(page)).toBeVisible();
  await pin(page, '4711');
  await expect(feld(page)).toHaveValue('Mein Geheimnis');
});

test('untere Leiste: drei gleich große Knöpfe, vierter nur auf Wunsch', async ({ page }) => {
  const leiste = page.locator('nav .knopf');
  const breiten = () => leiste.evaluateAll((k) => k.map((x) => Math.round(x.getBoundingClientRect().width)));
  await expect(leiste).toHaveText([/Kalender/, /Neuer Eintrag/, /Suche/, /Kommando/]);
  expect(new Set(await breiten()).size).toBe(1);
  const [schmal] = await breiten();
  await einstellungen(page);
  await page.getByRole('switch', { name: /Kommando/ }).click();
  await zu(page);
  await expect(leiste).toHaveText([/Kalender/, /Neuer Eintrag/, /Suche/]);
  expect(new Set(await breiten()).size).toBe(1);
  expect((await breiten())[0]).toBeGreaterThan(schmal);
  await page.reload();
  await expect(leiste).toHaveCount(3);
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await leiste.evaluateAll((k) => k.every((x) => x.scrollWidth <= x.clientWidth))).toBe(true);
  }
});
