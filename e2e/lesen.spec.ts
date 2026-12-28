import { expect, test, type Page } from '@playwright/test';

const buch = (page: Page) => page.locator('.lesebuch');
/** Der Eintrag, der gerade oben steht, und sein Abstand zum Rand. */
const oben = (page: Page) =>
  buch(page).evaluate((s) => {
    const r = s.getBoundingClientRect().top;
    const a = [...s.querySelectorAll<HTMLElement>('article')].find((x) => x.getBoundingClientRect().bottom > r + 80)!;
    return { text: a.innerText.split('\n').at(-1)!, abstand: Math.round(a.getBoundingClientRect().top - r) };
  });

/** 400 Tage, an jedem dritten steht nichts. */
test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Wie war dein Tag?')).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('tagebuch');
      r.onsuccess = () => ok(r.result);
    });
    const tx = db.transaction('eintraege', 'readwrite');
    for (let i = 0; i < 400; i++) {
      if (i % 3 === 2) continue;
      const d = new Date(Date.UTC(2025, 0, 1 + i));
      const tag = d.toISOString().slice(0, 10);
      tx.objectStore('eintraege').put({
        id: `e${i}`, tag, uhrzeit: '10:00', text: `Eintrag Nummer ${i} ${'mit etwas Text '.repeat((i * 7) % 40)}#${i}`, erstellt: d.toISOString(), geaendert: d.toISOString(),
      });
    }
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
});

const oeffne = (page: Page) => page.getByRole('button', { name: 'Alles lesen' }).click();

test('fortlaufend lesen: Ende, Anfang und alles dazwischen ohne Lücke', async ({ page }) => {
  await oeffne(page);
  await expect(page.getByText('#399')).toBeInViewport();
  const gesehen = new Set<string>();
  let letzter = 1000;
  for (let i = 0; i < 400; i++) {
    const s = await buch(page).evaluate((el) => {
      const da = [...el.querySelectorAll<HTMLElement>('article')].map((a) => a.dataset.eintrag!);
      el.scrollTop -= 700;
      return { da, amAnfang: el.scrollTop === 0, zahl: el.querySelectorAll('section').length };
    });
    s.da.forEach((x) => gesehen.add(x));
    expect(s.zahl).toBeLessThanOrEqual(80);
    const nr = Number((await oben(page)).text.split('#').at(-1));
    expect(nr).toBeLessThanOrEqual(letzter); // springt nie zurück
    letzter = nr;
    if (s.amAnfang && gesehen.has('e0')) break;
    await page.waitForTimeout(20);
  }
  expect(gesehen.size).toBe(267);
  await expect(page.getByText('Eintrag Nummer 0 #0')).toBeInViewport();
});

test('beim Nachladen bleibt die Stelle stehen', async ({ page }) => {
  await oeffne(page);
  await expect(page.getByText('#399')).toBeInViewport();
  for (let i = 0; i < 15; i++) {
    const verschoben = await buch(page).evaluate(async (s) => {
      const el = [...s.querySelectorAll('article')].find((a) => a.getBoundingClientRect().top > 0)!;
      const vorher = el.getBoundingClientRect().top;
      const p = s.scrollTop;
      s.scrollTop -= 400;
      const erwartet = vorher + (p - s.scrollTop);
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      return Math.abs(el.getBoundingClientRect().top - erwartet);
    });
    expect(verschoben).toBeLessThan(2);
  }
});

test('Datum springt über den Kalender, Eintrag öffnet zum Bearbeiten, Weiterlesen führt zurück', async ({ page }) => {
  await oeffne(page);
  await page.getByRole('button', { name: /Zu einem anderen Tag springen/ }).last().click();
  await page.getByRole('combobox', { name: 'Jahr' }).selectOption('2025');
  await page.getByRole('combobox', { name: 'Monat' }).selectOption('6');
  await page.getByRole('button', { name: /^15\. Juni 2025/ }).click();
  const ziel = page.getByRole('region', { name: /15\. Juni 2025/ });
  await expect(ziel).toBeInViewport();
  expect(Math.abs((await ziel.boundingBox())!.y)).toBeLessThan(2);
  await buch(page).evaluate((s) => (s.scrollTop += 500));
  const vorher = await oben(page);
  await page.locator('.lesetext', { hasText: vorher.text }).click({ position: { x: 30, y: Math.max(5, 100 - vorher.abstand) } });
  await expect(page.locator('.datumzahl')).toContainText('2025');
  const feld = page.getByPlaceholder('Hier schreiben …');
  await feld.fill(`${await feld.inputValue()} Ergänzt`);
  await page.getByRole('button', { name: 'Weiterlesen' }).click();
  await expect(buch(page).getByText('Ergänzt')).toBeAttached();
  const nachher = await oben(page);
  expect(nachher.text).toBe(`${vorher.text} Ergänzt`);
  expect(nachher.abstand).toBe(vorher.abstand);
  // Stark gekürzt: Der Eintrag bleibt trotzdem im Bild.
  await page.locator('.lesetext', { hasText: 'Ergänzt' }).click({ position: { x: 30, y: Math.max(5, 100 - vorher.abstand) } });
  await feld.fill('Ganz kurz');
  await page.getByRole('button', { name: 'Weiterlesen' }).click();
  await expect(buch(page).getByText('Ganz kurz')).toBeInViewport();
  await page.getByRole('button', { name: 'Lesen beenden' }).click();
  await expect(page.getByRole('button', { name: 'Weiterlesen' })).toHaveCount(0);
});

test('Bilder lassen sich groß ansehen, aber hier nicht löschen', async ({ page }) => {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 90;
    c.height = 60;
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('galerie').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('.karte .bilder img')).toHaveCount(1);
  await oeffne(page);
  await page.locator('.lesebuch').getByRole('button', { name: 'Bild 1 von 1 öffnen' }).click();
  await expect(page.getByRole('dialog', { name: 'Bild' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bild löschen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Bild schließen' }).click();
  await expect(page.getByRole('dialog', { name: 'Lesen' })).toBeVisible();
});
