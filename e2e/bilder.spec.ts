import { expect, test, type Page } from '@playwright/test';

/** Malt ein Testbild im Browser, damit keine echten Fotos im Repository liegen. */
async function malBild(page: Page, breite: number, hoehe: number, farbe = '#37a') {
  const b64 = await page.evaluate(([b, h, f]) => {
    const c = document.createElement('canvas');
    c.width = b as number;
    c.height = h as number;
    const s = c.getContext('2d')!;
    s.fillStyle = f as string;
    s.fillRect(0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg').split(',')[1];
  }, [breite, hoehe, farbe]);
  return { name: 'bild.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}

/** Ergänzt Kameradaten: "um 90 Grad gedreht" (Ausrichtung 6). */
function mitKameradaten(jpeg: Buffer) {
  const exif = Buffer.concat([
    Buffer.from('Exif\0\0', 'latin1'),
    Buffer.from('4d4d002a00000008', 'hex'),
    Buffer.from('0001' + '0112' + '0003' + '00000001' + '00060000' + '00000000', 'hex'),
  ]);
  const laenge = Buffer.alloc(2);
  laenge.writeUInt16BE(exif.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from('ffe1', 'hex'), laenge, exif, jpeg.subarray(2)]);
}

const gespeicherteBilder = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('tagebuch');
      r.onsuccess = () => ok(r.result);
    });
    const alle = await new Promise<any[]>((ok) => {
      const r = db.transaction('bilder').objectStore('bilder').getAll();
      r.onsuccess = () => ok(r.result);
    });
    db.close();
    return Promise.all(
      alle.map(async (b) => {
        const m = await createImageBitmap(b.daten);
        return { breite: m.width, hoehe: m.height, typ: b.daten.type, exif: (await b.daten.text()).includes('Exif') };
      }),
    );
  });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
});

test('Bilder ohne Text: verkleinert, nach Neuladen da, im Kalender markiert', async ({ page }) => {
  await page.getByTestId('galerie').setInputFiles([await malBild(page, 3000, 1500), await malBild(page, 600, 400, '#a53')]);
  await expect(page.locator('.bilder img')).toHaveCount(2);
  await expect(page.getByRole('status')).toHaveText('Auf diesem Gerät gespeichert');
  const masse = (await gespeicherteBilder(page)).map((b) => `${b.breite}x${b.hoehe} ${b.typ}`).sort();
  expect(masse).toEqual(['2000x1000 image/jpeg', '600x400 image/jpeg']);
  await page.reload();
  await expect(page.locator('.bilder img')).toHaveCount(2);
  await page.getByRole('button', { name: 'Kalender', exact: true }).click();
  await expect(page.getByRole('button', { name: /mit Eintrag/ })).toHaveCount(1);
});

test('Kamerabild wird richtig gedreht und verliert die Kameradaten', async ({ page }) => {
  const bild = await malBild(page, 300, 100);
  const buffer = mitKameradaten(bild.buffer);
  expect(buffer.includes('Exif')).toBe(true);
  await page.getByTestId('kamera').setInputFiles({ ...bild, buffer });
  await expect(page.locator('.bilder img')).toHaveCount(1);
  expect(await gespeicherteBilder(page)).toEqual([{ breite: 100, hoehe: 300, typ: 'image/jpeg', exif: false }]);
});

test('Vollbild, blättern und einzeln löschen', async ({ page }) => {
  await page.getByTestId('galerie').setInputFiles([await malBild(page, 500, 400), await malBild(page, 400, 700, '#a53')]);
  await expect(page.locator('.bilder img')).toHaveCount(2);
  await page.getByRole('button', { name: 'Bild 1 von 2 öffnen' }).click();
  await expect(page.getByRole('img', { name: 'Bild 1 von 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Nächstes Bild' }).click();
  await expect(page.getByRole('img', { name: 'Bild 2 von 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Bild löschen' }).click();
  // Escape verhält sich wie die Zurück-Taste auf Android: Nur die Frage schließt sich.
  await page.keyboard.press('Escape');
  await expect(page.getByText('Bild löschen?')).toHaveCount(0);
  await expect(page.getByText('2 von 2')).toBeVisible();
  await page.getByRole('button', { name: 'Bild löschen' }).click();
  await page.getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page.getByRole('img', { name: 'Bild 1 von 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Bild schließen' }).click();
  await expect(page.locator('.bilder img')).toHaveCount(1);
  await expect.poll(async () => (await gespeicherteBilder(page)).length).toBe(1);
});

test('unlesbare Datei: verständliche Meldung, andere Bilder und Text bleiben', async ({ page }) => {
  await page.keyboard.type('Mein Text');
  await page.getByTestId('galerie').setInputFiles([
    { name: 'kaputt.heic', mimeType: 'image/heic', buffer: Buffer.from('kein Bild') },
    await malBild(page, 200, 200),
  ]);
  await expect(page.getByRole('alert')).toContainText('Ein Bild konnte nicht gelesen werden');
  await expect(page.locator('.bilder img')).toHaveCount(1);
  await expect(page.getByPlaceholder('Hier schreiben …')).toHaveValue('Mein Text');
});

test('Tippen während der Bildverarbeitung verliert weder Text noch Bild', async ({ page }) => {
  const bilder = await Promise.all([1, 2, 3].map(() => malBild(page, 4000, 3000)));
  await page.getByTestId('galerie').setInputFiles(bilder);
  const text = 'Während die Bilder laden, schreibe ich einfach weiter und weiter.';
  await page.getByPlaceholder('Hier schreiben …').pressSequentially(text, { delay: 5 });
  await expect(page.locator('.bilder img')).toHaveCount(3);
  await page.reload();
  await expect(page.locator('.bilder img')).toHaveCount(3);
  await expect(page.getByPlaceholder('Hier schreiben …')).toHaveValue(text);
});

test('Tageswechsel während der Bildverarbeitung', async ({ page }) => {
  await page.getByTestId('galerie').setInputFiles([await malBild(page, 4000, 3000), await malBild(page, 4000, 3000)]);
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await expect(page.getByText('An diesem Tag steht noch nichts.')).toBeVisible();
  await expect.poll(async () => (await gespeicherteBilder(page)).length).toBe(2);
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(page.locator('.bilder img')).toHaveCount(2);
});
