import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Tag } from '../lib/datum';
import { istLeer, naechsterZeitpunkt, sortiert, type Bild, type Eintrag } from './typen';

interface Schema extends DBSchema {
  eintraege: { key: string; value: Eintrag; indexes: { tag: string } };
  bilder: { key: string; value: Bild; indexes: { eintragId: string } };
}

/** Lokaler Bestand in IndexedDB. Die App arbeitet immer hiermit, Speicherorte werden nur abgeglichen. */
export class Datenbank {
  private constructor(private db: IDBPDatabase<Schema>) {}

  static async oeffne(name = 'tagebuch', beiVeraltet: () => void = () => {}): Promise<Datenbank> {
    const db = await openDB<Schema>(name, 2, {
      upgrade(d, von) {
        if (von < 1) d.createObjectStore('eintraege', { keyPath: 'id' }).createIndex('tag', 'tag');
        if (von < 2) d.createObjectStore('bilder', { keyPath: 'id' }).createIndex('eintragId', 'eintragId');
      },
      blocking() {
        // Eine neuere App-Version in einem anderen Tab möchte die Datenbank umbauen.
        db.close();
        beiVeraltet();
      },
    });
    return new Datenbank(db);
  }

  async eintraegeAm(tag: Tag): Promise<Eintrag[]> {
    const alle = await this.db.getAllFromIndex('eintraege', 'tag', tag);
    return sortiert(alle.filter((e) => !e.geloescht));
  }

  async alleEintraege(): Promise<Eintrag[]> {
    return (await this.alleMitGeloeschten()).filter((e) => !e.geloescht);
  }

  alleMitGeloeschten(): Promise<Eintrag[]> {
    return this.db.getAll('eintraege');
  }

  /** Alles oder nichts. Auch hier ersetzt ein älterer Stand nie einen neueren. */
  async speichereAlle(liste: Eintrag[]): Promise<void> {
    const tx = this.db.transaction('eintraege', 'readwrite', { durability: 'strict' });
    for (const e of liste) {
      const alt = await tx.store.get(e.id);
      if (!alt || e.geaendert > alt.geaendert) await tx.store.put(e);
    }
    await tx.done;
  }

  /** Einschließlich Löschmarkierungen. */
  hole(id: string): Promise<Eintrag | undefined> {
    return this.db.get('eintraege', id);
  }

  /** Schreibt nur, wenn der Stand neuer ist. So kann ein verspäteter Schreibvorgang nichts Neueres ersetzen. */
  async speichere(e: Eintrag): Promise<boolean> {
    const tx = this.db.transaction('eintraege', 'readwrite', { durability: 'strict' });
    const alt = await tx.store.get(e.id);
    const neuer = !alt || e.geaendert > alt.geaendert;
    if (neuer) await tx.store.put(e);
    await tx.done;
    return neuer;
  }

  /** Löscht Text und Bilder und lässt nur die Markierung zurück. */
  async loesche(e: Eintrag): Promise<void> {
    const tx = this.db.transaction(['eintraege', 'bilder'], 'readwrite', { durability: 'strict' });
    const eintraege = tx.objectStore('eintraege');
    const bilder = tx.objectStore('bilder');
    const alt = await eintraege.get(e.id);
    const basis = alt && alt.geaendert > e.geaendert ? alt : e;
    const { bilder: _, fassungVon: __, ...ohneBilder } = basis;
    await eintraege.put({ ...ohneBilder, text: '', geloescht: true, geaendert: naechsterZeitpunkt(basis.geaendert) });
    for (const id of await bilder.index('eintragId').getAllKeys(e.id)) await bilder.delete(id);
    await tx.done;
  }

  async speichereBild(b: Bild): Promise<void> {
    const tx = this.db.transaction('bilder', 'readwrite', { durability: 'strict' });
    await tx.store.put(b);
    await tx.done;
  }

  holeBild(id: string): Promise<Bild | undefined> {
    return this.db.get('bilder', id);
  }

  bildKennungen(): Promise<string[]> {
    return this.db.getAllKeys('bilder');
  }

  async ordneBilderZu(liste: { bildId: string; eintragId: string }[]): Promise<void> {
    const tx = this.db.transaction('bilder', 'readwrite', { durability: 'strict' });
    for (const { bildId, eintragId } of liste) {
      const b = await tx.store.get(bildId);
      if (b) await tx.store.put({ ...b, eintragId });
    }
    await tx.done;
  }

  async loescheBild(id: string): Promise<void> {
    await this.db.delete('bilder', id);
  }

  /** Tage eines Monats ("JJJJ-MM"), an denen etwas geschrieben wurde. */
  async tageMitEintraegen(monat: string): Promise<Set<Tag>> {
    const alle = await this.db.getAllFromIndex('eintraege', 'tag', IDBKeyRange.bound(`${monat}-01`, `${monat}-31`));
    return new Set(alle.filter((e) => !e.geloescht && !istLeer(e)).map((e) => e.tag));
  }

  schliesse(): void {
    this.db.close();
  }
}
