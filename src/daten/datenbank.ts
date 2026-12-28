import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Tag } from '../lib/datum';
import { naechsterZeitpunkt, sortiert, type Eintrag } from './typen';

interface Schema extends DBSchema {
  eintraege: { key: string; value: Eintrag; indexes: { tag: string } };
}

/** Lokaler Bestand in IndexedDB. Die App arbeitet immer hiermit, Speicherorte werden nur abgeglichen. */
export class Datenbank {
  private constructor(private db: IDBPDatabase<Schema>) {}

  static async oeffne(name = 'tagebuch'): Promise<Datenbank> {
    const db = await openDB<Schema>(name, 1, {
      upgrade(d) {
        d.createObjectStore('eintraege', { keyPath: 'id' }).createIndex('tag', 'tag');
      },
      blocking() {
        // Eine neuere App-Version in einem anderen Tab möchte die Datenbank umbauen.
        db.close();
      },
    });
    return new Datenbank(db);
  }

  async eintraegeAm(tag: Tag): Promise<Eintrag[]> {
    const alle = await this.db.getAllFromIndex('eintraege', 'tag', tag);
    return sortiert(alle.filter((e) => !e.geloescht));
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

  async loesche(e: Eintrag): Promise<void> {
    const tx = this.db.transaction('eintraege', 'readwrite', { durability: 'strict' });
    const alt = await tx.store.get(e.id);
    const basis = alt && alt.geaendert > e.geaendert ? alt : e;
    await tx.store.put({ ...basis, text: '', geloescht: true, geaendert: naechsterZeitpunkt(basis.geaendert) });
    await tx.done;
  }

  /** Tage eines Monats ("JJJJ-MM"), an denen etwas geschrieben wurde. */
  async tageMitEintraegen(monat: string): Promise<Set<Tag>> {
    const alle = await this.db.getAllFromIndex('eintraege', 'tag', IDBKeyRange.bound(`${monat}-01`, `${monat}-31`));
    return new Set(alle.filter((e) => !e.geloescht && e.text.trim()).map((e) => e.tag));
  }

  schliesse(): void {
    this.db.close();
  }
}
