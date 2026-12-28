import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { eingepasst } from '../src/daten/bilder';
import { Datenbank } from '../src/daten/datenbank';
import { geaendert, istLeer, neuerEintrag, type Bild } from '../src/daten/typen';

const bildFuer = (eintragId: string): Bild => ({
  id: crypto.randomUUID(), eintragId, breite: 10, hoehe: 5, daten: new Blob(['gross']), vorschau: new Blob(['klein']),
});

describe('Bilder', () => {
  it('verkleinert auf die längste Seite und vergrößert nie', () => {
    expect(eingepasst(4000, 3000, 2000)).toEqual({ breite: 2000, hoehe: 1500 });
    expect(eingepasst(3000, 6000, 2000)).toEqual({ breite: 1000, hoehe: 2000 });
    expect(eingepasst(800, 600, 2000)).toEqual({ breite: 800, hoehe: 600 });
    expect(eingepasst(9000, 1, 2000).hoehe).toBe(1);
  });

  it('entfernt mit dem Eintrag nur dessen Bilder', async () => {
    const db = await Datenbank.oeffne('bilder-loeschen');
    const a = neuerEintrag('2026-12-28');
    const b = neuerEintrag('2026-12-28');
    const [ba, bb] = [bildFuer(a.id), bildFuer(b.id)];
    await db.speichereBild(ba);
    await db.speichereBild(bb);
    const mitBild = geaendert(a, { bilder: [{ id: ba.id, breite: 10, hoehe: 5 }] });
    expect(istLeer(mitBild)).toBe(false);
    await db.speichere(mitBild);
    expect((await db.tageMitEintraegen('2026-12')).size).toBe(1);
    await db.loesche(mitBild);
    expect(await db.holeBild(ba.id)).toBeUndefined();
    expect(await db.holeBild(bb.id)).toBeDefined();
    expect((await db.hole(a.id))?.bilder).toBeUndefined();
    db.schliesse();
  });

  it('übernimmt Einträge aus der ersten App-Version', async () => {
    const alt = await openDB('umbau', 1, {
      upgrade(d) {
        d.createObjectStore('eintraege', { keyPath: 'id' }).createIndex('tag', 'tag');
      },
    });
    await alt.put('eintraege', { ...neuerEintrag('2026-12-28'), text: 'von früher' });
    alt.close();
    const db = await Datenbank.oeffne('umbau');
    expect((await db.eintraegeAm('2026-12-28'))[0].text).toBe('von früher');
    db.schliesse();
  });
});
