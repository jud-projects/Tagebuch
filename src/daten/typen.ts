import { heute, uhrzeitVon, type Tag } from '../lib/datum';

export interface Eintrag {
  id: string;
  tag: Tag;
  /** Angezeigte Uhrzeit "HH:MM" in Ortszeit. */
  uhrzeit: string;
  text: string;
  /** ISO-Zeitpunkte in UTC. */
  erstellt: string;
  geaendert: string;
  /** Gelöschte Einträge bleiben als Markierung erhalten, damit sie nicht von einem anderen Gerät zurückkehren. */
  geloescht?: true;
}

export function neuerEintrag(tag: Tag = heute(), jetzt = new Date()): Eintrag {
  const zeit = jetzt.toISOString();
  return { id: crypto.randomUUID(), tag, uhrzeit: uhrzeitVon(jetzt), text: '', erstellt: zeit, geaendert: zeit };
}

/** Immer später als der bisherige Stand, auch wenn die Geräteuhr zurückgestellt wurde. */
export function naechsterZeitpunkt(bisher: string, jetzt = Date.now()): string {
  return new Date(Math.max(jetzt, Date.parse(bisher) + 1)).toISOString();
}

export function geaendert(e: Eintrag, neu: Partial<Pick<Eintrag, 'text' | 'uhrzeit'>>): Eintrag {
  return { ...e, ...neu, geaendert: naechsterZeitpunkt(e.geaendert) };
}

export const sortiert = (liste: Eintrag[]): Eintrag[] =>
  [...liste].sort((a, b) => a.uhrzeit.localeCompare(b.uhrzeit) || a.erstellt.localeCompare(b.erstellt));
