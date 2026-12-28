import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { FakeDrive } from '../tests/hilfen/fakedrive';

test.use({ storageState: { cookies: [], origins: [] } });

const feld = (page: Page) => page.getByPlaceholder('Hier schreiben …');
const status = (page: Page) => page.getByRole('status', { name: 'Speicherstatus' });
const schreibe = async (page: Page, text: string) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.keyboard.type(text);
};

/** Stellt Googles Anmeldung und Drive nach. */
async function leiteUm(context: BrowserContext, drive: FakeDrive) {
  await context.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.anmeldungen = [];
        window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: (x) => {
          window.anmeldungen.push(x);
          if (window.bricht) return setTimeout(() => o.error_callback({ type: 'popup_closed' }), 0);
          setTimeout(() => o.callback({ access_token: 'gut', expires_in: 3600, scope: window.ohneRecht ? '' : o.scope }), 20);
        } }) } } };`,
    }),
  );
  await context.route('https://www.googleapis.com/**', async (r) => {
    const q = r.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, content-type', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const a = drive.behandle(q.method(), q.url(), q.headers(), q.postDataBuffer() ?? Buffer.alloc(0));
    return r.fulfill({ status: a.status, body: a.body, contentType: a.type, headers });
  });
}

const verbinde = async (page: Page) => {
  await page.getByRole('button', { name: /In deinem Google Drive/ }).click();
  await page.getByRole('button', { name: 'Mit Google anmelden' }).click();
  await expect(status(page)).toHaveText('In Google Drive gespeichert');
};

async function geraet(browser: Browser, drive: FakeDrive, use: object, baseURL: string) {
  const context = await browser.newContext({ ...use, baseURL, storageState: { cookies: [], origins: [] } });
  await leiteUm(context, drive);
  const page = await context.newPage();
  await page.goto('./');
  return page;
}

test('Eintrag mit Bild kommt auf dem zweiten Gerät an, die Änderung kommt zurück', async ({ browser, baseURL }, info) => {
  const drive = new FakeDrive();
  const a = await geraet(browser, drive, info.project.use, baseURL!);
  await verbinde(a);
  await schreibe(a, 'Vom Handy');
  const b64 = await a.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 600;
    c.getContext('2d')!.fillRect(0, 0, 900, 600);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await a.getByTestId('galerie').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(a.locator('.bilder img')).toHaveCount(1);
  await expect.poll(() => drive.von('tag')[0]?.inhalt.toString() ?? '', { timeout: 15_000 }).toContain('"bilder"');

  const b = await geraet(browser, drive, info.project.use, baseURL!);
  await verbinde(b);
  await expect(feld(b)).toHaveValue('Vom Handy');
  await expect(b.locator('.bilder img')).toHaveCount(1);
  await feld(b).fill('Vom Handy, ergänzt am Laptop');
  await expect.poll(() => drive.von('lesen')[0].inhalt.toString(), { timeout: 15_000 }).toContain('ergänzt am Laptop');

  // Zurück zum Handy: ganz ohne Knopf.
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(feld(a)).toHaveValue('Vom Handy, ergänzt am Laptop');
  await a.context().close();
  await b.context().close();
});

test('ohne Internet Geschriebenes wird später nachgeholt', async ({ page, context }) => {
  const drive = new FakeDrive();
  await leiteUm(context, drive);
  await page.goto('./');
  await verbinde(page);
  await context.setOffline(true);
  await schreibe(page, 'Im Zug geschrieben');
  await expect(status(page)).toHaveText('Offline, auf diesem Gerät gespeichert');
  await context.setOffline(false);
  await expect.poll(() => drive.von('tag')[0]?.inhalt.toString() ?? '').toContain('Im Zug geschrieben');
  await expect(status(page)).toHaveText('In Google Drive gespeichert');
});

test('abgelaufener Zugang erneuert sich beim nächsten normalen Antippen', async ({ page, context }) => {
  const drive = new FakeDrive();
  await leiteUm(context, drive);
  await page.goto('./');
  await verbinde(page);
  await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('tagebuch.google')!);
    localStorage.setItem('tagebuch.google', JSON.stringify({ ...g, bis: 0 }));
  });
  await page.reload();
  await expect(status(page)).toContainText('Anmeldung nötig');
  await page.waitForFunction(() => 'anmeldungen' in window);
  await schreibe(page, 'Einfach losgeschrieben');
  await expect(status(page)).toHaveText('In Google Drive gespeichert', { timeout: 15_000 });
  await expect(feld(page)).toHaveValue('Einfach losgeschrieben');
  expect(await page.evaluate(() => (window as any).anmeldungen)).toEqual([{ prompt: '', login_hint: 'test@example.com' }]);
  await expect.poll(() => drive.von('tag')[0]?.inhalt.toString() ?? '', { timeout: 15_000 }).toContain('losgeschrieben');
});

test('anderes Konto wird nicht vermischt', async ({ page, context }) => {
  const drive = new FakeDrive();
  await leiteUm(context, drive);
  await page.goto('./');
  await verbinde(page);
  drive.email = 'anders@example.com';
  await page.evaluate(() => localStorage.setItem('tagebuch.google', JSON.stringify({ konto: 'test@example.com' })));
  await page.reload();
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('alert')).toContainText('Dieses Tagebuch gehört zu test@example.com');
  await page.getByRole('button', { name: 'Schließen' }).click();
  await expect(status(page)).toContainText('Anmeldung nötig');
});

test('Abbruch und fehlende Erlaubnis werden erklärt', async ({ page, context }) => {
  await leiteUm(context, new FakeDrive());
  await page.goto('./');
  await page.getByRole('button', { name: /In deinem Google Drive/ }).click();
  const anmelden = page.getByRole('button', { name: 'Mit Google anmelden' });
  await expect(anmelden).toBeEnabled();
  await page.evaluate(() => ((window as any).bricht = true));
  await anmelden.click();
  await expect(page.getByRole('alert')).toContainText('abgebrochen');
  await page.evaluate(() => Object.assign(window, { bricht: false, ohneRecht: true }));
  await anmelden.click();
  await expect(page.getByRole('alert')).toContainText('Häkchen');
});

test('nur auf diesem Gerät: Warnung, kein Kontakt zu Google, später umstellbar', async ({ page, context }) => {
  const fremd: string[] = [];
  context.on('request', (r) => !r.url().startsWith('http://localhost') && !r.url().startsWith('blob:') && fremd.push(r.url()));
  const drive = new FakeDrive();
  await leiteUm(context, drive);
  await page.goto('./');
  await page.getByRole('button', { name: /Nur auf diesem Gerät/ }).click();
  await expect(page.getByText('unwiederbringlich weg')).toBeVisible();
  await page.getByRole('button', { name: 'Nur hier speichern' }).click();
  await schreibe(page, 'Schon da');
  await expect(status(page)).toHaveText('Auf diesem Gerät gespeichert');
  expect(fremd).toEqual([]);
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await page.getByRole('button', { name: 'Google Drive verbinden' }).click();
  await page.getByRole('button', { name: 'Mit Google anmelden' }).click();
  await expect.poll(() => drive.von('tag')[0]?.inhalt.toString() ?? '').toContain('Schon da');
  await page.getByRole('button', { name: 'Google Drive trennen' }).click();
  await page.getByRole('button', { name: 'Trennen', exact: true }).click();
  await page.getByRole('button', { name: 'Einstellungen schließen' }).click();
  await expect(status(page)).toHaveText('Auf diesem Gerät gespeichert');
  await expect(feld(page)).toHaveValue('Schon da');
  expect(drive.von('tag')).toHaveLength(1);
});

test('vergessene PIN: Google-Anmeldung hebt die Sperre nach einer Stunde auf', async ({ page, context }) => {
  await leiteUm(context, new FakeDrive());
  await page.goto('./');
  await verbinde(page);
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await page.getByRole('button', { name: 'Sperre einrichten' }).click();
  await page.getByLabel('Neue PIN', { exact: true }).fill('4711');
  await page.getByLabel('Neue PIN wiederholen').fill('4711');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Ich habe den Code aufgeschrieben').check();
  await page.getByRole('button', { name: 'Sperre einschalten' }).click();
  await page.getByRole('button', { name: 'Jetzt sperren' }).click();
  await page.getByRole('button', { name: 'PIN vergessen?' }).click();
  await page.getByRole('button', { name: /mit Google anmelden/ }).click();
  await expect(page.getByText('in 60 Minuten hier aufheben')).toBeVisible();
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('tagebuch.sperre')!);
    localStorage.setItem('tagebuch.sperre', JSON.stringify({ ...d, zuruecksetzenAb: Date.now() - 1 }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'PIN vergessen?' }).click();
  await page.getByRole('button', { name: 'Sperre jetzt aufheben' }).click();
  await page.getByRole('button', { name: 'Tagebuch öffnen' }).click();
  await expect(page.getByRole('button', { name: 'Neuer Eintrag' })).toBeVisible();
});
