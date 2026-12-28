import type { ZipReader } from '@zip.js/zip.js';
import type { Datenbank } from './datenbank';
import { planeEinspielen, type Einspielplan } from './einspielen';
import { bildpfad, FormatFehler, KOPFDATEI, kopfdatei, LESEDATEI, liesTag, nachTagen, ORDNER, pruefeFormat, schreibeTag, tagespfad } from './format';
import { alsKlartext } from './klartext';
import type { Eintrag } from './typen';
import { heute } from '../lib/datum';

export type Fortschritt = (erledigt: number, gesamt: number) => void;

/** Wird erst bei Bedarf geladen, damit die App schnell startet. */
async function ladeZip() {
  const zip = await import('@zip.js/zip.js');
  zip.configure({ useWebWorkers: false });
  return zip;
}

const lebende = (alle: Eintrag[]) => alle.filter((e) => !e.geloescht);
const bilderVon = (alle: Eintrag[]) => lebende(alle).flatMap((e) => (e.bilder ?? []).map((b) => ({ id: b.id, eintragId: e.id })));

export async function erstelleSicherung(db: Datenbank, fortschritt: Fortschritt = () => {}) {
  const zip = await ladeZip();
  const alle = await db.alleMitGeloeschten();
  const bilder = bilderVon(alle);
  const datei = new zip.ZipWriter(new zip.BlobWriter('application/zip'));
  const text = (pfad: string, inhalt: string) => datei.add(`${ORDNER}/${pfad}`, new zip.TextReader(inhalt));

  await text(KOPFDATEI, kopfdatei());
  await text(LESEDATEI, alsKlartext(alle));
  for (const [tag, eintraege] of nachTagen(alle)) await text(tagespfad(tag), schreibeTag(tag, eintraege));

  // Nacheinander: So liegt immer nur ein Bild im Arbeitsspeicher.
  let fehlend = 0;
  const drin = new Set<string>();
  for (const [i, { id }] of bilder.entries()) {
    fortschritt(i, bilder.length);
    if (drin.has(id)) continue;
    drin.add(id);
    const bild = await db.holeBild(id);
    if (bild) await datei.add(`${ORDNER}/${bildpfad(id)}`, new zip.BlobReader(bild.daten), { level: 0 });
    else fehlend++;
  }
  return {
    datei: await datei.close(),
    name: `Tagebuch-Sicherung-${heute()}.zip`,
    eintraege: lebende(alle).length,
    bilder: drin.size - fehlend,
    fehlend,
  };
}

export interface Sicherung {
  eintraege: Eintrag[];
  unlesbar: number;
  bild(id: string): Promise<Blob | null>;
  schliesse(): Promise<void>;
}

/** Öffnet eine Sicherung und prüft sie, ohne etwas zu verändern. Bilder werden erst beim Einspielen gelesen. */
export async function oeffneSicherung(datei: Blob): Promise<Sicherung> {
  const zip = await ladeZip();
  const leser: ZipReader<Blob> = new zip.ZipReader(new zip.BlobReader(datei), { checkSignature: true });
  try {
    const inhalt = new Map((await leser.getEntries()).filter((e) => !e.directory).map((e) => [e.filename.replace(/\\/g, '/'), e]));
    // Der Ordner kann beim erneuten Verpacken umbenannt oder verschachtelt worden sein.
    const kopf = [...inhalt.keys()]
      .filter((p) => (p === KOPFDATEI || p.endsWith(`/${KOPFDATEI}`)) && !p.startsWith('__MACOSX'))
      .sort((a, b) => a.length - b.length)[0];
    if (kopf === undefined) throw new FormatFehler();
    const wurzel = kopf.slice(0, -KOPFDATEI.length);
    const text = (pfad: string) => inhalt.get(pfad)!.getData!(new zip.TextWriter());

    pruefeFormat(await text(kopf));
    const eintraege: Eintrag[] = [];
    let unlesbar = 0;
    for (const pfad of inhalt.keys()) {
      if (!pfad.startsWith(`${wurzel}tage/`) || !pfad.endsWith('.json')) continue;
      const tag = liesTag(await text(pfad));
      eintraege.push(...tag.eintraege);
      unlesbar += tag.unlesbar;
    }
    return {
      eintraege,
      unlesbar,
      async bild(id) {
        const e = inhalt.get(wurzel + bildpfad(id));
        try {
          return e ? await e.getData!(new zip.BlobWriter('image/jpeg')) : null;
        } catch {
          return null; // beschädigt, wird als fehlend gemeldet
        }
      },
      schliesse: () => leser.close(),
    };
  } catch (fehler) {
    await leser.close().catch(() => {});
    throw fehler instanceof FormatFehler ? fehler : new FormatFehler();
  }
}

export interface Einspielergebnis extends Einspielplan {
  bilder: number;
  fehlendeBilder: number;
}

export async function spieleEin(
  db: Datenbank,
  sicherung: Sicherung,
  geloeschteHolen: boolean,
  vorschau: (bild: Blob) => Promise<Blob>,
  fortschritt: Fortschritt = () => {},
): Promise<Einspielergebnis> {
  const lokal = await db.alleMitGeloeschten();
  const plan = planeEinspielen(lokal, sicherung.eintraege, geloeschteHolen);

  const danach = new Map(lokal.map((e) => [e.id, e]));
  for (const e of plan.schreiben) danach.set(e.id, e);
  const vorhanden = new Set(await db.bildKennungen());
  const inSicherung = new Set(sicherung.eintraege.map((e) => e.id));
  const noetig = bilderVon([...danach.values()]).filter((b) => !vorhanden.has(b.id) && inSicherung.has(b.eintragId));

  // Erst die Bilder, dann die Einträge: Bricht das Einlesen ab, zeigt kein Eintrag ins Leere, und ein zweiter Versuch ergänzt den Rest.
  let bilder = 0;
  for (const [i, { id, eintragId }] of noetig.entries()) {
    fortschritt(i, noetig.length);
    const daten = await sicherung.bild(id);
    if (!daten) continue;
    let klein: Blob;
    try {
      klein = await vorschau(daten);
    } catch {
      continue;
    }
    await db.speichereBild({ id, eintragId, daten, vorschau: klein });
    bilder++;
  }
  await db.ordneBilderZu(plan.umziehen);
  await db.speichereAlle(plan.schreiben);
  return { ...plan, bilder, fehlendeBilder: noetig.length - bilder };
}
