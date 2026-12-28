import 'fake-indexeddb/auto';
import { BlobReader, BlobWriter, TextReader, TextWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/daten/datenbank';
import { planeEinspielen, zweiteFassung } from '../src/daten/einspielen';
import { FormatFehler, liesTag, schreibeTag, ZuNeu } from '../src/daten/format';
import { alsKlartext } from '../src/daten/klartext';
import { erstelleSicherung, oeffneSicherung, spieleEin } from '../src/daten/sicherung';
import { geaendert, type Eintrag } from '../src/daten/typen';

const eintrag = (id: string, text: string, minute = 0, tag = '2026-12-28'): Eintrag => {
  const zeit = `2026-12-28T10:${String(minute).padStart(2, '0')}:00.000Z`;
  return { id, tag, uhrzeit: '11:00', text, erstellt: '2026-12-28T10:00:00.000Z', geaendert: zeit };
};
const vorschau = async () => new Blob(['klein']);
const packe = async (dateien: Record<string, string>) => {
  const z = new ZipWriter(new BlobWriter());
  for (const [pfad, inhalt] of Object.entries(dateien)) await z.add(pfad, new TextReader(inhalt));
  return z.close();
};
const sortiert = (l: Eintrag[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));

let nr = 0;
let a: Datenbank;
let b: Datenbank;
beforeEach(async () => {
  a = await Datenbank.oeffne(`sicherung-a${nr}`);
  b = await Datenbank.oeffne(`sicherung-b${nr++}`);
});

const fuelle = async () => {
  await a.speichere({
    ...eintrag('eins', 'Äpfel & "Zitate"\nzweite Zeile 🎄'),
    bilder: [{ id: 'bild1', breite: 4, hoehe: 3, aufgenommen: '2026-12-24T18:30', ort: 'Salzburg', position: { lat: 47.8, lon: 13.04 } }],
  });
  await a.speichereBild({ id: 'bild1', eintragId: 'eins', daten: new Blob(['bilddaten'], { type: 'image/jpeg' }), vorschau: new Blob(['v']) });
  await a.speichere(eintrag('zwei', 'Anderer Tag', 1, '2025-03-12'));
  await a.speichere(eintrag('weg', 'Geheim', 2));
  await a.loesche((await a.hole('weg'))!);
};

describe('Sicherung', () => {
  it('stellt auf einem leeren Gerät alles wieder her', async () => {
    await fuelle();
    const s = await erstelleSicherung(a);
    expect([s.eintraege, s.bilder, s.fehlend]).toEqual([2, 1, 0]);
    const offen = await oeffneSicherung(s.datei);
    const e = await spieleEin(b, offen, false, vorschau);
    expect([e.neu, e.bilder, e.fehlendeBilder]).toEqual([2, 1, 0]);
    expect(sortiert(await b.alleMitGeloeschten())).toEqual(sortiert(await a.alleMitGeloeschten()));
    const bild = (await b.holeBild('bild1'))!;
    expect(await bild.daten.text()).toBe('bilddaten');
    expect(bild.eintragId).toBe('eins');
    // Ein zweites Mal ändert nichts.
    const nochmal = await spieleEin(b, offen, false, vorschau);
    expect([nochmal.neu, nochmal.aktualisiert, nochmal.fassungen, nochmal.bilder]).toEqual([0, 0, 0, 0]);
  });

  it('enthält die Klartext-Kopie und keine gelöschten Texte', async () => {
    await fuelle();
    const { datei } = await erstelleSicherung(a);
    const z = new ZipReader(new BlobReader(datei));
    const inhalt = new Map<string, string>();
    for (const e of await z.getEntries()) if (!e.directory) inhalt.set(e.filename, await e.getData!(new TextWriter()));
    expect([...inhalt.keys()].sort()).toEqual([
      'Tagebuch/Tagebuch zum Lesen.txt', 'Tagebuch/bilder/bild1.jpg', 'Tagebuch/tage/2025-03-12.json',
      'Tagebuch/tage/2026-12-28.json', 'Tagebuch/tagebuch.json',
    ]);
    expect(inhalt.get('Tagebuch/Tagebuch zum Lesen.txt')).toContain('zweite Zeile 🎄');
    expect([...inhalt.values()].join()).not.toContain('Geheim');
  });

  it('ergänzt beim zweiten Versuch ein Bild, das beim ersten fehlte', async () => {
    await fuelle();
    const offen = await oeffneSicherung((await erstelleSicherung(a)).datei);
    const erster = await spieleEin(b, { ...offen, bild: async () => null }, false, vorschau);
    expect([erster.neu, erster.fehlendeBilder]).toEqual([2, 1]);
    expect((await spieleEin(b, offen, false, vorschau)).bilder).toBe(1);
  });

  it('holt Gelöschtes nur auf Wunsch zurück, samt Bild', async () => {
    await fuelle();
    const offen = await oeffneSicherung((await erstelleSicherung(a)).datei);
    await a.loesche((await a.hole('eins'))!);
    expect((await spieleEin(a, offen, false, vorschau)).geloescht).toBe(1);
    expect((await a.hole('eins'))!.geloescht).toBe(true);
    await spieleEin(a, offen, true, vorschau);
    expect((await a.hole('eins'))!.geloescht).toBeUndefined();
    expect((await a.hole('eins'))!.text).toContain('Äpfel');
    expect(await a.holeBild('bild1')).toBeDefined();
  });

  it('gibt der zweiten Fassung ihre Bilder mit', async () => {
    const alt = { ...eintrag('x', 'Meine Fassung', 1), bilder: [{ id: 'nurhier', breite: 1, hoehe: 1 }] };
    await b.speichere(alt);
    await b.speichereBild({ id: 'nurhier', eintragId: 'x', daten: new Blob(['d']), vorschau: new Blob(['v']) });
    await a.speichere(eintrag('x', 'Ganz anders', 5));
    const e = await spieleEin(b, await oeffneSicherung((await erstelleSicherung(a)).datei), false, vorschau);
    expect(e.fassungen).toBe(1);
    const fassung = (await b.alleEintraege()).find((f) => f.fassungVon === 'x')!;
    expect(fassung.text).toBe('Meine Fassung');
    expect((await b.holeBild('nurhier'))!.eintragId).toBe(fassung.id);
    // Wird das Original gelöscht, bleibt das Bild der Fassung.
    await b.loesche((await b.hole('x'))!);
    expect(await b.holeBild('nurhier')).toBeDefined();
  });

  it('liest auch umbenannt und neu verpackt', async () => {
    const datei = await packe({
      'Downloads/Mein Buch/tagebuch.json': '{"format":1}',
      'Downloads/Mein Buch/tage/2026-12-28.json': schreibeTag('2026-12-28', [eintrag('q', 'Hallo')]),
      '__MACOSX/tagebuch.json': 'Müll',
    });
    expect((await oeffneSicherung(datei)).eintraege.map((e) => e.text)).toEqual(['Hallo']);
  });

  it('weist Fremdes, Beschädigtes und zu Neues ab', async () => {
    await expect(oeffneSicherung(new Blob(['kein zip']))).rejects.toBeInstanceOf(FormatFehler);
    await expect(oeffneSicherung(await packe({ 'urlaub.txt': 'x' }))).rejects.toBeInstanceOf(FormatFehler);
    await expect(oeffneSicherung(await packe({ 'tagebuch.json': '{"format":2}' }))).rejects.toBeInstanceOf(ZuNeu);
    await fuelle();
    const { datei } = await erstelleSicherung(a);
    await expect(oeffneSicherung(datei.slice(0, datei.size / 2))).rejects.toBeInstanceOf(FormatFehler);
  });
});

describe('Einspielplan', () => {
  it('ersetzt nie einen neueren Stand und löscht nichts', () => {
    const lokal = [eintrag('n', 'neu hier', 9), eintrag('g', 'lebt hier', 1)];
    const plan = planeEinspielen(lokal, [eintrag('n', 'alt', 1), { ...eintrag('g', '', 9), geloescht: true }], false);
    expect(plan.schreiben).toEqual([]);
    expect(plan.unveraendert).toBe(2);
  });
  it('macht nur bei Widerspruch eine zweite Fassung', () => {
    const alt = eintrag('x', 'Kurz', 1);
    expect(zweiteFassung(alt, eintrag('x', 'Kurz und mehr', 2))).toBeNull();
    const f = zweiteFassung(alt, eintrag('x', 'Etwas anderes', 2))!;
    expect(f).toMatchObject({ text: 'Kurz', fassungVon: 'x' });
    expect(zweiteFassung(alt, eintrag('x', 'Etwas anderes', 3))!.id).toBe(f.id);
    expect(liesTag(schreibeTag(f.tag, [f])).eintraege).toEqual([f]);
  });
  it('übergeht unbrauchbare Einträge, aber zählt sie', () => {
    const json = JSON.stringify({ format: 1, eintraege: [eintrag('ok', 'gut'), { id: '../boese', text: 1 }, null, { ...eintrag('t', 'x'), tag: '2026-02-31' }] });
    expect(liesTag(json)).toEqual({ eintraege: [eintrag('ok', 'gut')], unlesbar: 3 });
  });
});

describe('Klartext', () => {
  it('ist nach Tagen geordnet und nennt die Bilder', () => {
    const t = alsKlartext([
      { ...eintrag('1', 'Später'), bilder: [{ id: 'b', breite: 1, hoehe: 1, ort: 'Salzburg', aufgenommen: '2026-12-24T18:30' }] },
      eintrag('2', 'Früher', 0, '2025-03-12'),
      { ...eintrag('3', 'Unsichtbar'), geloescht: true },
      geaendert(eintrag('4', ''), {}),
    ]);
    expect(t.startsWith('\uFEFFMEIN TAGEBUCH\r\n')).toBe(true);
    expect(t).toContain('Einträge: 2');
    expect(t.indexOf('Früher')).toBeLessThan(t.indexOf('Später'));
    expect(t).toContain('Mittwoch, 12. März 2025\r\n=======================\r\n');
    expect(t).toContain('[Bild: Salzburg | 24. Dezember 2026, 18:30 Uhr | bilder/b.jpg]');
    expect(t).not.toContain('Unsichtbar');
    expect(t.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });
});
