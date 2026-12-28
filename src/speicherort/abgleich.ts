import type { Datenbank } from '../daten/datenbank';
import { FormatFehler, kopfdatei, liesTag, nachTagen, pruefeFormat, schreibeTag, ZuNeu } from '../daten/format';
import { alsKlartext } from '../daten/klartext';
import type { Eintrag } from '../daten/typen';
import { AnmeldungNoetig, Offline, sha256, SpeicherVoll, type Ablage, type Datei } from './ablage';

export type Abgleichstatus = 'fertig' | 'laeuft' | 'offline' | 'anmeldung' | 'voll' | 'veraltet' | 'fehler';

/** Ungenutzte Bilder bleiben erst liegen: Vielleicht lädt ein anderes Gerät den zugehörigen Eintrag gerade noch hoch. */
const SCHONFRIST = 60 * 60_000;
/** Eine große Lesedatei nicht nach jedem Satz neu hochladen, das kostet unterwegs Datenvolumen. */
const LESEDATEI_KLEIN = 200_000;
const LESEDATEI_PAUSE = 10 * 60_000;

export interface Werkzeuge {
  /** Schreibt offene Eingaben in die Datenbank. */
  sichere: () => Promise<unknown>;
  vorschau: (bild: Blob) => Promise<Blob>;
  /** Etwas vom Speicherort ist in die Datenbank gekommen. */
  nachNeuem: () => void;
  /** Wahr, solange nichts eingespielt werden darf. */
  besetzt?: () => boolean;
  jetzt?: () => number;
}

export class Besetzt extends Error {}

export class Abgleich {
  private leseUm = -Infinity;

  constructor(
    private db: Datenbank,
    private ablage: Ablage,
    private w: Werkzeuge,
  ) {}

  /**
   * Ein vollständiger Durchgang. Er merkt sich nichts vom letzten Mal, sondern vergleicht Prüfsummen. Bricht er ab oder
   * kommt ihm ein anderes Gerät dazwischen, holt der nächste Durchgang alles nach.
   * Meldet, in wie vielen Millisekunden noch etwas nachzuholen ist (0: nichts).
   */
  async lauf(): Promise<number> {
    await this.w.sichere();
    const dateien = await this.ablage.liste();
    const von = (art: Datei['art']) => nachSchluessel(dateien.filter((d) => d.art === art));

    const kopf = von('kopf').get('')?.[0];
    if (kopf) await this.pruefeKopf(kopf);
    else await this.ablage.schreibe('kopf', '', alsBlob(kopfdatei(), 'application/json'));

    // 1. Alles holen, was sich vom eigenen Stand unterscheidet.
    const tage = von('tag');
    const lokal = nachTagen(await this.db.alleMitGeloeschten());
    let neues = false;
    try {
      await nebeneinander([...tage], 6, async ([tag, liste]) => {
        const eigene = await sha256(schreibeTag(tag, lokal.get(tag) ?? []));
        for (const datei of [...liste]) {
          if (datei.sha256 === eigene) continue;
          const fremde = await this.liesTagesdatei(datei, liste);
          if (!fremde.length) continue;
          await this.w.sichere();
          if (this.w.besetzt?.()) throw new Besetzt();
          if (await this.db.vereine(fremde)) neues = true;
        }
      });
    } finally {
      if (neues) this.w.nachNeuem();
    }

    // 2. Erst Bilder, dann die Einträge, die auf sie verweisen.
    const alle = await this.db.alleMitGeloeschten();
    const bilder = von('bild');
    const gebraucht = new Map(alle.filter((e) => !e.geloescht).flatMap((e) => (e.bilder ?? []).map((b) => [b.id, e.id] as const)));
    const vorhanden = new Set(await this.db.bildKennungen());
    for (const id of gebraucht.keys()) {
      if (bilder.has(id) || !vorhanden.has(id)) continue;
      const bild = await this.db.holeBild(id);
      if (bild) await this.ablage.schreibe('bild', id, bild.daten);
    }
    await nebeneinander([...nachTagen(alle)], 4, async ([tag, eintraege]) => {
      const json = schreibeTag(tag, eintraege);
      const [erste, ...doppelte] = tage.get(tag) ?? [];
      if (erste?.sha256 !== (await sha256(json))) await this.ablage.schreibe('tag', tag, alsBlob(json, 'application/json'), erste);
      for (const d of doppelte) await this.ablage.entferne(d);
    });

    // 3. Fehlende Bilder holen, damit sie auch ohne Internet da sind.
    let bilderFehlen = false;
    await nebeneinander([...gebraucht], 2, async ([id, eintragId]) => {
      const datei = bilder.get(id)?.[0];
      if (!datei || vorhanden.has(id)) return;
      const daten = new Blob([await this.ablage.lies(datei)], { type: 'image/jpeg' });
      let vorschau: Blob;
      try {
        vorschau = await this.w.vorschau(daten);
      } catch {
        bilderFehlen = true;
        return;
      }
      await this.db.speichereBild({ id, eintragId, daten, vorschau });
    });

    // 4. Aufräumen, aber nur bei vollständigem Überblick.
    if (!dateien.some((d) => d.art === 'beschaedigt') && !bilderFehlen) {
      for (const art of ['kopf', 'lesen'] as const) for (const d of von(art).get('')?.slice(1) ?? []) await this.ablage.entferne(d);
      const alt = new Date(this.jetzt() - SCHONFRIST).toISOString();
      for (const [id, liste] of bilder) {
        for (const d of gebraucht.has(id) ? liste.slice(1) : liste) if (d.erstellt < alt) await this.ablage.entferne(d);
      }
    }
    return this.schreibeLesedatei(alle, von('lesen').get('')?.[0]);
  }

  private jetzt = () => (this.w.jetzt ?? Date.now)();

  private async pruefeKopf(kopf: Datei): Promise<void> {
    if (kopf.sha256 === (await sha256(kopfdatei()))) return;
    try {
      pruefeFormat(await (await this.ablage.lies(kopf)).text());
    } catch (fehler) {
      if (fehler instanceof ZuNeu || !(fehler instanceof FormatFehler)) throw fehler;
      await this.ablage.schreibe('kopf', '', alsBlob(kopfdatei(), 'application/json'), kopf);
    }
  }

  /** Eine ganz oder teilweise unlesbare Datei wird beiseitegelegt statt überschrieben. */
  private async liesTagesdatei(datei: Datei, liste: Datei[]): Promise<Eintrag[]> {
    const text = await (await this.ablage.lies(datei)).text();
    let ergebnis = { eintraege: [] as Eintrag[], unlesbar: 1 };
    try {
      ergebnis = liesTag(text);
    } catch (fehler) {
      if (fehler instanceof ZuNeu || !(fehler instanceof FormatFehler)) throw fehler;
    }
    if (ergebnis.unlesbar) {
      await this.ablage.stelleBeiseite(datei);
      liste.splice(liste.indexOf(datei), 1);
    }
    return ergebnis.eintraege;
  }

  private async schreibeLesedatei(alle: Eintrag[], vorhanden?: Datei): Promise<number> {
    // Der Zeitstempel "Stand:" allein ist kein Grund zum Hochladen.
    const kennzeichen = await sha256(alsKlartext(alle, new Date(0)));
    if (vorhanden?.kennzeichen === kennzeichen) return 0;
    const inhalt = alsBlob(alsKlartext(alle, new Date(this.jetzt())), 'text/plain; charset=utf-8');
    const rest = this.leseUm + LESEDATEI_PAUSE - this.jetzt();
    if (inhalt.size > LESEDATEI_KLEIN && rest > 0) return rest;
    await this.ablage.schreibe('lesen', '', inhalt, vorhanden, kennzeichen);
    this.leseUm = this.jetzt();
    return 0;
  }
}

export function statusZu(fehler: unknown): Abgleichstatus {
  if (fehler instanceof AnmeldungNoetig) return 'anmeldung';
  if (fehler instanceof Offline) return 'offline';
  if (fehler instanceof SpeicherVoll) return 'voll';
  if (fehler instanceof ZuNeu) return 'veraltet';
  return 'fehler';
}

const alsBlob = (text: string, type: string) => new Blob([text], { type });

/** Die älteste Datei steht vorn. So wählen alle Geräte bei doppelten dieselbe. */
function nachSchluessel(dateien: Datei[]): Map<string, Datei[]> {
  const m = new Map<string, Datei[]>();
  const sortiert = [...dateien].sort((a, b) => a.erstellt.localeCompare(b.erstellt) || a.id.localeCompare(b.id));
  for (const d of sortiert) m.set(d.schluessel, [...(m.get(d.schluessel) ?? []), d]);
  return m;
}

async function nebeneinander<T>(liste: T[], anzahl: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  let abbruch = false;
  const arbeiter = async () => {
    while (i < liste.length && !abbruch) {
      try {
        await fn(liste[i++]);
      } catch (fehler) {
        abbruch = true;
        throw fehler;
      }
    }
  };
  const ergebnisse = await Promise.allSettled(Array.from({ length: anzahl }, arbeiter));
  const fehler = ergebnisse.find((e) => e.status === 'rejected');
  if (fehler) throw fehler.reason;
}
