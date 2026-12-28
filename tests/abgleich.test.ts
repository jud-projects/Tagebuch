import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Autosave } from '../src/daten/autosave';
import { Datenbank } from '../src/daten/datenbank';
import { ZuNeu } from '../src/daten/format';
import { geaendert, neuerEintrag, type Eintrag } from '../src/daten/typen';
import { vereine, vergleiche } from '../src/daten/vereinen';
import { Abgleich, Besetzt, statusZu, type Werkzeuge } from '../src/speicherort/abgleich';
import { AnmeldungNoetig, Offline, SpeicherVoll } from '../src/speicherort/ablage';
import { DriveAblage } from '../src/speicherort/drive';
import { FakeDrive } from './hilfen/fakedrive';

const TAG = '2026-12-28';
let nr = 0;
let sitzung = 0;
/** In der App hat jeder Start eine eigene Sitzung. Hier teilen sich die Geräte eine, deshalb wird der Name ausgetauscht. */
const als = (geraet: string, e: Eintrag, vorher?: Eintrag): Eintrag => {
  const stand = { ...vorher?.stand };
  stand[geraet] = (stand[geraet] ?? 0) + 1;
  return { ...e, stand };
};

async function geraet(drive: FakeDrive, w: Partial<Werkzeuge> = {}) {
  const name = `g${nr++}`;
  const db = await Datenbank.oeffne(name);
  const ablage = new DriveAblage(() => 'gut', drive.fetch, async () => {});
  let neues = 0;
  const abgleich = new Abgleich(db, ablage, {
    sichere: async () => {}, vorschau: async () => new Blob(['v']), nachNeuem: () => void neues++, ...w,
  });
  return {
    name, db, abgleich, lauf: () => abgleich.lauf(), neues: () => neues,
    async schreibe(text: string, id?: string, tag = TAG) {
      const alt = id ? await db.hole(id) : undefined;
      const e = als(name, alt ? geaendert(alt, { text }) : { ...neuerEintrag(tag), text }, alt);
      await db.speichere(e);
      return e.id;
    },
    async loesche(id: string) {
      const alt = (await db.hole(id))!;
      const zeit = new Date(Date.parse(alt.geaendert) + 1).toISOString();
      await db.vereine([als(name, { id, tag: alt.tag, uhrzeit: alt.uhrzeit, text: '', erstellt: alt.erstellt, geaendert: zeit, geloescht: true }, alt)]);
    },
    texte: async () => (await db.alleEintraege()).map((e) => e.text).sort(),
  };
}

let drive: FakeDrive;
beforeEach(() => void (drive = new FakeDrive()));

describe('Versionsstände', () => {
  it('erkennt Nachfolger und unabhängige Änderungen', () => {
    expect(vergleiche({ a: 1 }, { a: 1 })).toBe('gleich');
    expect(vergleiche({ a: 2, b: 1 }, { a: 1 })).toBe('neuer');
    expect(vergleiche(undefined, { a: 1 })).toBe('aelter');
    expect(vergleiche({ a: 2 }, { a: 1, b: 1 })).toBe('getrennt');
  });
  it('kommt unabhängig von der Reihenfolge zum gleichen Ergebnis', () => {
    const e = neuerEintrag(TAG);
    const a = als('a', geaendert(e, { text: 'eins' }), e);
    const b = als('b', geaendert(e, { text: 'zwei' }), e);
    expect(vereine(a, b)).toEqual(vereine(b, a));
    expect(vereine(a, b).fassung).not.toBeNull();
  });
});

describe('Abgleich', () => {
  it('bringt Eintrag und Bild auf ein zweites Gerät und die Änderung zurück', async () => {
    const [a, b] = [await geraet(drive), await geraet(drive)];
    const id = await a.schreibe('Hallo');
    await a.db.speichereBild({ id: 'bild1', eintragId: id, daten: new Blob(['jpeg'], { type: 'image/jpeg' }), vorschau: new Blob(['v']) });
    const e = (await a.db.hole(id))!;
    await a.db.speichere(als(a.name, geaendert(e, { bilder: [{ id: 'bild1', breite: 2, hoehe: 1, ort: 'Graz' }] }), e));
    await a.lauf();
    expect(drive.pfade()).toEqual([
      'Tagebuch/Tagebuch zum Lesen.txt', 'Tagebuch/bilder/bild1.jpg', `Tagebuch/tage/${TAG}.json`, 'Tagebuch/tagebuch.json',
    ]);
    await b.lauf();
    expect(await b.db.alleEintraege()).toEqual(await a.db.alleEintraege());
    expect(await (await b.db.holeBild('bild1'))!.daten.text()).toBe('jpeg');
    expect(b.neues()).toBe(1);
    await b.schreibe('Hallo und mehr', id);
    await b.lauf();
    await a.lauf();
    expect(await a.texte()).toEqual(['Hallo und mehr']);
    expect(drive.von('lesen')[0].inhalt.toString()).toContain('Hallo und mehr');
  });

  it('überträgt beim zweiten Lauf nichts mehr', async () => {
    const a = await geraet(drive);
    await a.schreibe('Hallo');
    await a.lauf();
    drive.anfragen = [];
    await a.lauf();
    expect(drive.anfragen.every((x) => x.startsWith('GET') && x.includes('/files?'))).toBe(true);
  });

  it('verbindet ein vorhandenes Tagebuch, ohne es zu überschreiben', async () => {
    const [a, b] = [await geraet(drive), await geraet(drive)];
    await a.schreibe('vom alten Handy');
    await a.lauf();
    await b.schreibe('schon am neuen geschrieben');
    await b.lauf();
    await a.lauf();
    expect(await a.texte()).toEqual(['schon am neuen geschrieben', 'vom alten Handy']);
    expect(await b.texte()).toEqual(await a.texte());
  });

  it('behält bei widersprüchlichen Änderungen beide Fassungen, auf allen Geräten gleich', async () => {
    const [a, b] = [await geraet(drive), await geraet(drive)];
    const id = await a.schreibe('Start');
    await a.lauf();
    await b.lauf();
    await a.schreibe('Fassung Handy', id);
    await b.schreibe('Fassung Laptop', id);
    for (const g of [a, b, a, b]) await g.lauf();
    expect(await a.texte()).toEqual(['Fassung Handy', 'Fassung Laptop']);
    expect(await b.db.alleMitGeloeschten()).toEqual(await a.db.alleMitGeloeschten());
    expect((await a.db.alleEintraege()).filter((e) => e.fassungVon)).toHaveLength(1);
    // Die aufgeräumte zweite Fassung kommt nicht wieder.
    await a.loesche((await a.db.alleEintraege()).find((e) => e.fassungVon)!.id);
    for (const g of [a, b, a]) await g.lauf();
    expect(await b.texte()).toHaveLength(1);
    expect(await a.texte()).toHaveLength(1);
  });

  it('macht keine zweite Fassung nach langem Schreiben auf nur einem Gerät', async () => {
    const [a, b] = [await geraet(drive), await geraet(drive)];
    const id = await a.schreibe('Start');
    await a.lauf();
    await b.lauf();
    for (let i = 0; i < 5; i++) {
      await b.schreibe(`ganz neu ${i}`, id);
      await b.lauf();
    }
    await a.lauf();
    expect(await a.texte()).toEqual(['ganz neu 4']);
  });

  it('überträgt Löschungen samt Bild, aber Geschriebenes geht vor', async () => {
    const [a, b] = [await geraet(drive, { jetzt: () => Date.now() + 2 * 3600_000 }), await geraet(drive)];
    const weg = await a.schreibe('weg');
    const umkaempft = await a.schreibe('alt');
    await a.db.speichereBild({ id: 'b1', eintragId: weg, daten: new Blob(['x']), vorschau: new Blob(['v']) });
    const e = (await a.db.hole(weg))!;
    await a.db.speichere(als(a.name, geaendert(e, { bilder: [{ id: 'b1', breite: 1, hoehe: 1 }] }), e));
    await a.lauf();
    await b.lauf();
    expect(await b.db.holeBild('b1')).toBeDefined();
    await a.loesche(weg);
    await a.loesche(umkaempft);
    await b.schreibe('weitergeschrieben', umkaempft);
    for (const g of [a, b, a]) await g.lauf();
    expect(await a.texte()).toEqual(['weitergeschrieben']);
    expect(await b.texte()).toEqual(['weitergeschrieben']);
    expect(await b.db.holeBild('b1')).toBeUndefined();
    expect(drive.von('bild')).toEqual([]);
  });

  it('schont frisch hochgeladene Bilder ohne Eintrag', async () => {
    const a = await geraet(drive);
    const ablage = new DriveAblage(() => 'gut', drive.fetch);
    await ablage.liste();
    await ablage.schreibe('bild', 'unterwegs', new Blob(['x']));
    await a.lauf();
    expect(drive.von('bild')).toHaveLength(1);
  });

  it.each(Array.from({ length: Number(process.env.LAEUFE ?? 10) }, (_, i) => i + 1))('verliert auch bei gleichzeitigem Hochladen nichts (%i)', async (saat) => {
    const geraete = [await geraet(drive), await geraet(drive), await geraet(drive)];
    let zufall = saat * 7919;
    const wuerfle = (n: number) => (zufall = (zufall * 48271) % 2147483647) % n;
    const marken: string[] = [];
    for (let runde = 0; runde < 40; runde++) {
      const g = geraete[wuerfle(3)];
      const alle = await g.db.alleEintraege();
      const marke = `<${marken.length}>`;
      marken.push(marke);
      if (alle.length && wuerfle(4)) {
        const e = alle[wuerfle(alle.length)];
        await g.schreibe(e.text + marke, e.id);
      } else await g.schreibe(marke, undefined, `2026-12-0${1 + wuerfle(3)}`);
      if (!wuerfle(2)) await Promise.all(geraete.filter(() => wuerfle(2)).map((x) => x.lauf()));
    }
    for (let i = 0; i < 3; i++) for (const g of geraete) await g.lauf();
    const [a, b, c] = await Promise.all(geraete.map((g) => g.db.alleMitGeloeschten()));
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    const text = a.map((e) => e.text).join();
    expect(marken.filter((m) => !text.includes(m))).toEqual([]);
    expect(new Set(drive.von('tag').map((d) => d.name)).size).toBe(drive.von('tag').length);
  });

  it('gleicht alte Einträge ohne Versionsstand ab und kommt zur Ruhe', async () => {
    const [a, b] = [await geraet(drive), await geraet(drive)];
    const { stand: _, ...alt } = { ...neuerEintrag(TAG), text: 'aus der alten Version' };
    await a.db.speichere(alt);
    await b.db.speichere({ ...alt, text: 'auf dem Laptop anders', geaendert: '2030-01-01T00:00:00.000Z' });
    for (const g of [a, b, a, b]) await g.lauf();
    expect(await a.texte()).toEqual(['auf dem Laptop anders', 'aus der alten Version']);
    expect(await b.texte()).toEqual(await a.texte());
    drive.anfragen = [];
    await a.lauf();
    await b.lauf();
    expect(drive.anfragen.filter((x) => !x.startsWith('GET'))).toEqual([]);
  });

  it('stellt alles wieder her, wenn der Ordner in Drive gelöscht wurde', async () => {
    const a = await geraet(drive);
    await a.schreibe('Hallo');
    await a.lauf();
    await a.lauf(); // erst jetzt hat Google die neuen Dateien auch aufgelistet
    for (const d of drive.dateien.values()) d.trashed = true;
    await a.lauf();
    expect(drive.pfade()).toHaveLength(3);
  });

  it('legt Beschädigtes beiseite, statt es zu überschreiben', async () => {
    const a = await geraet(drive);
    await a.schreibe('Hallo');
    await a.lauf();
    drive.von('tag')[0].inhalt = Buffer.from('{kaputt');
    await a.lauf();
    expect(drive.von('beschaedigt')[0].inhalt.toString()).toBe('{kaputt');
    expect(drive.von('tag')[0].inhalt.toString()).toContain('Hallo');
  });

  it('fasst Daten einer neueren App-Version nicht an', async () => {
    const a = await geraet(drive);
    await a.schreibe('Hallo');
    await a.lauf();
    drive.von('kopf')[0].inhalt = Buffer.from('{"format":2}');
    await a.schreibe('neu');
    drive.anfragen = [];
    await expect(a.lauf()).rejects.toBeInstanceOf(ZuNeu);
    expect(drive.anfragen.filter((x) => !x.startsWith('GET'))).toEqual([]);
  });

  it('spielt während eines Diktats nichts ein', async () => {
    let besetzt = true;
    const [a, b] = [await geraet(drive), await geraet(drive, { besetzt: () => besetzt })];
    await a.schreibe('Hallo');
    await a.lauf();
    await expect(b.lauf()).rejects.toBeInstanceOf(Besetzt);
    expect(await b.texte()).toEqual([]);
    besetzt = false;
    await b.lauf();
    expect(await b.texte()).toEqual(['Hallo']);
  });

  it('versucht es bei Überlastung erneut und benennt andere Fehler', async () => {
    const a = await geraet(drive);
    await a.schreibe('Hallo');
    let mal = 0;
    drive.stoerung = () => (mal++ < 2 ? { status: 403, body: '{"reason":"userRateLimitExceeded"}' } : null);
    await a.lauf();
    expect(drive.von('tag')).toHaveLength(1);
    const scheitert = async (fn: FakeDrive['stoerung']) => {
      drive.stoerung = fn;
      return statusZu(await a.lauf().catch((f) => f));
    };
    expect(await scheitert(() => ({ status: 401, body: '' }))).toBe('anmeldung');
    expect(await scheitert(() => ({ status: 403, body: 'storageQuotaExceeded' }))).toBe('voll');
    expect(await scheitert(() => { throw new Error('Netz weg'); })).toBe('offline');
    expect(await scheitert(() => ({ status: 404, body: '' }))).toBe('fehler');
    expect([new AnmeldungNoetig(), new Offline(), new SpeicherVoll()].map(statusZu)).toEqual(['anmeldung', 'offline', 'voll']);
  });

  it('lädt eine große Lesedatei höchstens alle zehn Minuten hoch', async () => {
    let uhr = Date.now();
    const a = await geraet(drive, { jetzt: () => uhr });
    const id = await a.schreibe('x'.repeat(250_000));
    expect(await a.lauf()).toBe(0);
    await a.schreibe('y'.repeat(250_000), id);
    expect(await a.lauf()).toBe(600_000);
    expect(drive.von('lesen')[0].inhalt.toString()).toContain('xxx');
    uhr += 600_000;
    expect(await a.lauf()).toBe(0);
    expect(drive.von('lesen')[0].inhalt.toString()).toContain('yyy');
  });
});

it('Tippen, während der Abgleich denselben Eintrag ändert: beides bleibt', async () => {
  const db = await Datenbank.oeffne(`tippen${sitzung++}`);
  const ablage = { length: 0, getItem: () => null, setItem() {}, removeItem() {}, key: () => null, clear() {} } as Storage;
  const auto = new Autosave(db, ablage);
  let vereint = 0;
  db.beiVereint = () => void vereint++;
  const e = { ...neuerEintrag(TAG), text: 'Start' };
  await db.speichere(e);
  auto.kenne([e]);
  auto.aendere(geaendert(e, { text: 'hier getippt' }));
  await db.vereine([als('anderes', geaendert(e, { text: 'von anderswo' }), e)]);
  await auto.sichere();
  expect((await db.alleEintraege()).map((x) => x.text).sort()).toEqual(['hier getippt', 'von anderswo']);
  expect(vereint).toBe(1);
});
