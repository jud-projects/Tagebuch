import { expect, test, type Page } from '@playwright/test';

const feld = (page: Page) => page.getByPlaceholder('Hier schreiben …');

/** Stellt die Spracherkennung nach. Gesteuert wird sie über window.sage() und window.pause(). */
async function mitErkennung(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.sitzungen = 0;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      start() { w.sitzungen++; w.r = this; w.sprache = (this as any).lang; setTimeout(() => (this as any).onstart?.(), 0); }
      stop() { setTimeout(() => (this as any).onend?.(), 20); }
      abort() {}
    };
    w.sage = (texte: string[], final = true) =>
      w.r.onresult({ results: texte.map((transcript) => Object.assign([{ transcript }], { isFinal: final })) });
    w.pause = () => w.r.onend();
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
}
const sage = (page: Page, ...texte: string[]) => page.evaluate((t) => (window as any).sage(t), texte);
const pause = async (page: Page) => {
  const n = await page.evaluate(() => { (window as any).pause(); return (window as any).sitzungen; });
  await page.waitForFunction((n) => (window as any).sitzungen > n, n);
};

test('diktieren mit Pausen, beenden, weiterschreiben, gespeichert', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'heute', 'heute schien', 'heute schien die Sonne');
  await expect(feld(page)).toHaveValue('Heute schien die Sonne');
  await pause(page);
  await sage(page, 'Punkt wir waren am See Punkt');
  await page.getByRole('button', { name: 'Diktat beenden' }).click();
  await expect(page.getByText('Ich höre zu …')).toHaveCount(0);
  await expect(feld(page)).toHaveValue('Heute schien die Sonne. Wir waren am See.');
  await feld(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.type(' Schön!');
  await page.reload();
  await expect(feld(page)).toHaveValue('Heute schien die Sonne. Wir waren am See. Schön!');
});

test('fügt an der Schreibmarke ein', async ({ page }) => {
  await mitErkennung(page);
  await page.keyboard.type('Wir waren im Garten.');
  for (let i = 0; i < 'im Garten.'.length; i++) await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'gestern Abend');
  await expect(feld(page)).toHaveValue('Wir waren gestern Abend im Garten.');
  await sage(page, 'gestern Abend lange');
  await expect(feld(page)).toHaveValue('Wir waren gestern Abend lange im Garten.');
});

test('Tippen beendet das Diktat, spätere Ergebnisse ändern nichts', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'eins');
  await feld(page).fill('Von Hand geändert');
  await sage(page, 'eins zwei drei');
  await expect(feld(page)).toHaveValue('Von Hand geändert');
  await expect(page.getByRole('button', { name: 'Diktat beenden' })).toHaveCount(0);
});

test('Kommandos werden im Diktat nur aufgeschrieben', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'Eintrag löschen');
  await pause(page);
  await sage(page, 'öffne den Kalender');
  await expect(feld(page)).toHaveValue('Eintrag löschen öffne den Kalender');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Tageswechsel während des Diktats behält den Text', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.evaluate(() => (window as any).sage(['noch vorläufig'], false));
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await expect(page.getByText('Ich höre zu …')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(feld(page)).toHaveValue('Noch vorläufig');
});

test('verständliche Meldungen, Schreiben geht immer', async ({ page, context }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await page.evaluate(() => { (window as any).r.onerror({ error: 'not-allowed' }); (window as any).r.onend(); });
  await expect(page.getByRole('alert')).toContainText('Das Mikrofon ist gesperrt');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByRole('alert')).toContainText('braucht das Handy Internet');
  await page.evaluate(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; });
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByRole('alert')).toContainText('Chrome oder Edge');
  await feld(page).fill('Geht trotzdem');
  await expect(page.getByRole('status', { name: 'Speicherstatus' })).toHaveText('Auf diesem Gerät gespeichert');
});

test('Einstellungen: Sprache und Steuerwörter wirken und bleiben', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('radio', { name: 'Deutsch' })).toBeChecked();
  await expect(page.locator('input[name=sprache]')).toHaveCount(2);
  await page.getByLabel('Englisch').check();
  await expect(page.getByText('„Question mark“')).toBeVisible();
  await page.getByLabel('Gesprochene Satzzeichen').uncheck();
  await expect(page.getByText('an Server von Google schicken')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'Period');
  await expect(feld(page)).toHaveValue('Period');
  expect(await page.evaluate(() => (window as any).sprache)).toBe('en-US');
});

test('bei langem Text bleibt die neueste Zeile sichtbar', async ({ page }) => {
  await mitErkennung(page);
  await page.getByRole('button', { name: 'Diktieren' }).click();
  await expect(page.getByText('Ich höre zu …')).toBeVisible();
  await sage(page, 'es war ein langer Tag und '.repeat(60) + 'Schluss');
  await expect(feld(page)).toHaveValue(/Schluss$/);
  const abstand = () => page.evaluate(() =>
    document.querySelector('.diktatleiste')!.getBoundingClientRect().top - document.querySelector('.karte textarea')!.getBoundingClientRect().bottom);
  await expect.poll(abstand).toBeGreaterThanOrEqual(0);
  expect(await abstand()).toBeLessThan(200);
});

test('automatische Satzzeichen sind an und abschaltbar', async ({ page }) => {
  await mitErkennung(page);
  const diktiere = async (...saetze: string[]) => {
    await page.getByRole('button', { name: 'Diktieren' }).click();
    await expect(page.getByText('Ich höre zu …')).toBeVisible();
    for (const [i, satz] of saetze.entries()) {
      if (i) {
        await page.waitForTimeout(1600);
        await pause(page);
      }
      await sage(page, satz);
    }
    await page.getByRole('button', { name: 'Diktat beenden' }).click();
    await expect(page.getByRole('button', { name: 'Diktat beenden' })).toHaveCount(0);
  };
  await diktiere('heute war ein langer Tag', 'wann haben wir endlich Urlaub');
  await expect(feld(page)).toHaveValue('Heute war ein langer Tag. Wann haben wir endlich Urlaub?');
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByLabel('Satzzeichen automatisch setzen').uncheck();
  await page.getByRole('button', { name: 'Einstellungen schließen' }).click();
  await diktiere('ich freue mich schon');
  await expect(feld(page)).toHaveValue('Heute war ein langer Tag. Wann haben wir endlich Urlaub? Ich freue mich schon');
});
