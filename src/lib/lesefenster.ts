import type { Eintrag } from '../daten/typen';
import { istLeer, sortiert } from '../daten/typen';
import { nachTagen } from '../daten/format';
import type { Tag } from './datum';

/** Nur ein Ausschnitt der Tage steht auf der Seite, damit sie auch nach Jahren flüssig bleibt. */
export interface Fenster {
  von: number;
  bis: number;
}
const SCHRITT = 10;
const HOECHSTENS = 80;

export type Lesetag = [tag: Tag, eintraege: Eintrag[]];

/** Alle beschriebenen Tage, der älteste zuerst. */
export const alsBuch = (alle: Eintrag[]): Lesetag[] =>
  [...nachTagen(alle.filter((e) => !e.geloescht && !istLeer(e)))].sort(([a], [b]) => a.localeCompare(b)).map(([t, e]) => [t, sortiert(e)]);

/** Der gesuchte oder nächste spätere beschriebene Tag, sonst der letzte. */
export function naechsterTag(buch: Lesetag[], tag: Tag): number {
  const i = buch.findIndex(([t]) => t >= tag);
  return i < 0 ? buch.length - 1 : i;
}

export const fensterUm = (i: number, anzahl: number): Fenster => ({ von: Math.max(0, i - SCHRITT), bis: Math.min(anzahl, i + SCHRITT) });

/** Erweitert in eine Richtung und lässt dafür weit entfernte Tage am anderen Ende weg. */
export function erweitere({ von, bis }: Fenster, richtung: 'frueher' | 'spaeter', anzahl: number): Fenster {
  if (richtung === 'frueher') {
    const neu = Math.max(0, von - SCHRITT);
    return { von: neu, bis: Math.min(bis, neu + HOECHSTENS) };
  }
  const neu = Math.min(anzahl, bis + SCHRITT);
  return { von: Math.max(von, neu - HOECHSTENS), bis: neu };
}
