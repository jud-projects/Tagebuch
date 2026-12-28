import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { Tag } from '../lib/datum';
import { groessterStand, istLeer, naechsterStand, naechsterZeitpunkt, sortiert, type Bild, type Eintrag } from './typen';
import { vereine, vergleiche } from './vereinen';

interface Schema extends DBSchema {
  eintraege: { key: string; value: Eintrag; indexes: { tag: string } };
  bilder: { key: string; value: Bild; indexes: { eintragId: string } };
}

type Schreibzugriff = IDBPTransaction<Schema, ('eintraege' | 'bilder')[], 'readwrite'>;

/** Schreibt das Ergebnis aus vorhandenem und hinzukommendem Stand samt zweiter Fassung. Meldet, ob sich etwas geändert hat. */
async function fuehreZusammen(tx: Schreibzugriff, l: Eintrag, f: Eintrag): Promise<boolean> {
  const eintraege = tx.objectStore('eintraege');
  const bilder = tx.objectStore('bilder');
  const { sieger, fassung } = vereine(l, f);
  if (sieger === l) return false;
  await eintraege.put(sieger);
  let bleiben = sieger.geloescht ? [] : (sieger.bilder ?? []).map((b) => b.id);
  if (fassung) {
    const da = await eintraege.get(fassung.id);
    if (!da) await eintraege.put(fassung);
    for (const { id } of da?.geloescht ? [] : (fassung.bilder ?? [])) {
      const bild = await bilder.get(id);
      if (bild) await bilder.put({ ...bild, eintragId: fassung.id });
      bleiben = [...bleiben, id];
    }
  }
  for (const { id } of l.bilder ?? []) if (!bleiben.includes(id)) await bilder.delete(id);
  return true;
}

/** Lokaler Bestand in IndexedDB. Die App arbeitet immer hiermit, Speicherorte werden nur abgeglichen. */
export class Datenbank {
  /** Zwei unabhängige Änderungen wurden beim Speichern zusammengeführt, die Anzeige ist veraltet. */
  beiVereint: () => void = () => {};
  private bildZuhoerer = new Set<(id: string) => void>();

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

  /**
   * Schreibt nur, was neuer ist. Ist der Stand in der Datenbank nicht der, auf dem die Änderung beruht (Abgleich oder
   * zweites Fenster kam dazwischen), bleiben beide erhalten.
   */
  async speichere(e: Eintrag): Promise<boolean> {
    const tx = this.db.transaction(['eintraege', 'bilder'], 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('eintraege');
    const alt = await store.get(e.id);
    let neuer: boolean;
    let vereint = false;
    if (!alt || (!alt.stand && !e.stand)) {
      neuer = !alt || e.geaendert > alt.geaendert;
      if (neuer) await store.put(e);
    } else {
      neuer = await fuehreZusammen(tx, alt, e);
      vereint = vergleiche((await store.get(e.id))!.stand, e.stand) !== 'gleich';
    }
    await tx.done;
    if (vereint) this.beiVereint();
    return neuer;
  }

  /** Nimmt Einträge vom Speicherort auf. Meldet, ob sich hier etwas geändert hat. */
  async vereine(fremde: Eintrag[]): Promise<boolean> {
    const tx = this.db.transaction(['eintraege', 'bilder'], 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('eintraege');
    let geaendert = false;
    // Zweite Fassungen zuerst, damit eine dort schon gelöschte nicht neu entsteht.
    for (const f of [...fremde].sort((a, b) => Number(!!b.fassungVon) - Number(!!a.fassungVon) || Number(!!b.geloescht) - Number(!!a.geloescht))) {
      const l = await store.get(f.id);
      if (!l) {
        await store.put(f);
        geaendert = true;
      } else if (await fuehreZusammen(tx, l, f)) geaendert = true;
    }
    await tx.done;
    return geaendert;
  }

  /** Löscht Text und Bilder und lässt nur die Markierung zurück. */
  async loesche(e: Eintrag): Promise<void> {
    const tx = this.db.transaction(['eintraege', 'bilder'], 'readwrite', { durability: 'strict' });
    const eintraege = tx.objectStore('eintraege');
    const bilder = tx.objectStore('bilder');
    const alt = await eintraege.get(e.id);
    const basis = alt && alt.geaendert > e.geaendert ? alt : e;
    const { bilder: _, fassungVon: __, ...ohneBilder } = basis;
    const stand = naechsterStand(groessterStand(alt?.stand, e.stand));
    await eintraege.put({ ...ohneBilder, text: '', geloescht: true, geaendert: naechsterZeitpunkt(basis.geaendert), stand });
    for (const id of await bilder.index('eintragId').getAllKeys(e.id)) await bilder.delete(id);
    await tx.done;
  }

  async speichereBild(b: Bild): Promise<void> {
    const tx = this.db.transaction('bilder', 'readwrite', { durability: 'strict' });
    await tx.store.put(b);
    await tx.done;
    this.bildZuhoerer.forEach((fn) => fn(b.id));
  }

  beobachteBilder(fn: (id: string) => void): () => void {
    this.bildZuhoerer.add(fn);
    return () => void this.bildZuhoerer.delete(fn);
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
