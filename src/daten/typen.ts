import { heute, uhrzeitVon, type Tag } from '../lib/datum';
import type { Kameradaten } from '../lib/kameradaten';

/** Verweis auf ein Bild. Die Bilddaten liegen getrennt und ändern sich nach dem Anlegen nie. */
export interface BildVerweis extends Kameradaten {
  id: string;
  breite: number;
  hoehe: number;
  /** Aufnahmeort für die Bildunterschrift, automatisch ermittelt oder von Hand geändert. */
  ort?: string;
}

export interface Bild {
  id: string;
  eintragId: string;
  /** JPEG, längste Seite höchstens 2000 px. */
  daten: Blob;
  /** Kleine Fassung für die Tagesansicht. */
  vorschau: Blob;
}

/** Zählt je Sitzung (App-Start) die Änderungen. Damit ist sicher erkennbar, ob ein Stand aus einem anderen hervorging. */
export type Stand = Record<string, number>;

const SITZUNG = crypto.randomUUID().slice(0, 8);

export function groessterStand(a: Stand = {}, b: Stand = {}): Stand {
  const s = { ...a };
  for (const [k, n] of Object.entries(b)) s[k] = Math.max(s[k] ?? 0, n);
  return s;
}

/** Der Stand nach einer weiteren Änderung hier. */
export const naechsterStand = (s: Stand = {}): Stand => ({ ...s, [SITZUNG]: (s[SITZUNG] ?? 0) + 1 });

export interface Eintrag {
  id: string;
  tag: Tag;
  /** Angezeigte Uhrzeit "HH:MM" in Ortszeit. */
  uhrzeit: string;
  text: string;
  bilder?: BildVerweis[];
  /** ISO-Zeitpunkte in UTC. */
  erstellt: string;
  geaendert: string;
  /** Gelöschte Einträge bleiben als Markierung erhalten, damit sie nicht von einem anderen Gerät zurückkehren. */
  geloescht?: true;
  /** Kennung des Eintrags, von dem dies eine abweichende zweite Fassung ist. */
  fassungVon?: string;
  /** Fehlt nur bei Einträgen aus der Zeit vor dem Abgleich. */
  stand?: Stand;
}

export function neuerEintrag(tag: Tag = heute(), jetzt = new Date()): Eintrag {
  const zeit = jetzt.toISOString();
  return { id: crypto.randomUUID(), tag, uhrzeit: uhrzeitVon(jetzt), text: '', erstellt: zeit, geaendert: zeit, stand: naechsterStand() };
}

/** Immer später als der bisherige Stand, auch wenn die Geräteuhr zurückgestellt wurde. */
export function naechsterZeitpunkt(bisher: string, jetzt = Date.now()): string {
  return new Date(Math.max(jetzt, Date.parse(bisher) + 1)).toISOString();
}

export function geaendert(e: Eintrag, neu: Partial<Pick<Eintrag, 'text' | 'uhrzeit' | 'bilder' | 'fassungVon'>>): Eintrag {
  return { ...e, ...neu, geaendert: naechsterZeitpunkt(e.geaendert), stand: naechsterStand(e.stand) };
}

export const istLeer = (e: Eintrag): boolean => !e.text.trim() && !e.bilder?.length;

export const sortiert = (liste: Eintrag[]): Eintrag[] =>
  [...liste].sort((a, b) => a.uhrzeit.localeCompare(b.uhrzeit) || a.erstellt.localeCompare(b.erstellt));
