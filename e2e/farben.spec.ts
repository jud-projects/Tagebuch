import { expect, test, type Page } from '@playwright/test';

const FARBEN = ['Beere', 'Blau', 'Türkis', 'Grün'];
const einstellungen = (page: Page) => page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
const waehle = (page: Page, name: string) => page.locator('.farbe', { hasText: name }).click();

/** Kleinster Kontrast der verwendeten Farbpaare, dazu Hintergrund und Statusleiste. */
const messe = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    const rgb = (farbe: string) => {
      probe.style.color = farbe;
      return getComputedStyle(probe).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    };
    const hell = (farbe: string) => {
      const [r, g, b] = rgb(farbe).map((w) => ((w /= 255) <= 0.04045 ? w / 12.92 : ((w + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const paare = [
      ['text', 'grund'], ['text', 'karte'], ['leise', 'grund'], ['leise', 'karte'], ['akzent', 'grund'], ['akzent', 'karte'],
      ['akzent', 'sanft'], ['auf-akzent', 'akzent'], ['auf-nacht', 'nacht'], ['gefahr', 'grund'], ['gefahr', 'karte'],
    ];
    const kontrast = Math.min(
      ...paare.map(([a, b]) => {
        const [x, y] = [hell(`var(--${a})`), hell(`var(--${b})`)];
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      }),
    );
    const leiste = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => matchMedia(m.media).matches)!;
    const werte = { kontrast, akzent: rgb('var(--akzent)').join(), grund: rgb('var(--grund)').join(), leiste: rgb(leiste.content).join() };
    probe.remove();
    return werte;
  });

for (const colorScheme of ['light', 'dark'] as const) {
  test(`vier gut lesbare Farben (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('./');
    await einstellungen(page);
    await expect(page.getByRole('radio', { name: 'Beere' })).toBeChecked();
    await page.setViewportSize({ width: 320, height: 700 });
    const akzente = new Set<string>();
    for (const name of FARBEN) {
      await waehle(page, name);
      await expect(page.getByRole('radio', { name })).toBeChecked();
      const w = await messe(page);
      expect(w.kontrast, name).toBeGreaterThanOrEqual(4.5);
      expect(w.leiste, name).toBe(w.grund);
      expect(await page.locator('.farbe').evaluateAll((f) => f.filter((x) => x.scrollWidth > x.clientWidth).length), name).toBe(0);
      akzente.add(w.akzent);
    }
    expect(akzente.size).toBe(4);
  });
}

test('die gewählte Farbe bleibt nach dem Neustart', async ({ page }) => {
  await page.goto('./');
  await einstellungen(page);
  await waehle(page, 'Türkis');
  const vorher = await messe(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Neuer Eintrag' })).toBeVisible();
  expect(await messe(page)).toEqual(vorher);
  await einstellungen(page);
  await expect(page.getByRole('radio', { name: 'Türkis' })).toBeChecked();
});
