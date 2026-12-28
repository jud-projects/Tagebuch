/** Ein Kalendertag in Ortszeit als "JJJJ-MM-TT". Nie über UTC umrechnen. */
export type Tag = string;

const zwei = (n: number) => String(n).padStart(2, '0');

export function tagVon(datum: Date): Tag {
  return `${String(datum.getFullYear()).padStart(4, '0')}-${zwei(datum.getMonth() + 1)}-${zwei(datum.getDate())}`;
}

export const heute = (): Tag => tagVon(new Date());

export function alsDatum(tag: Tag): Date {
  const [j, m, t] = tag.split('-').map(Number);
  // Mittags, damit die Zeitumstellung den Tag nicht verschiebt.
  return new Date(j, m - 1, t, 12);
}

export function verschiebe(tag: Tag, tage: number): Tag {
  const d = alsDatum(tag);
  d.setDate(d.getDate() + tage);
  return tagVon(d);
}

export const uhrzeitVon = (datum: Date): string => `${zwei(datum.getHours())}:${zwei(datum.getMinutes())}`;

export const wochentag = (tag: Tag): string => alsDatum(tag).toLocaleDateString('de-DE', { weekday: 'long' });

export const datumLang = (tag: Tag): string =>
  alsDatum(tag).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

export function relativ(tag: Tag, bezug: Tag = heute()): string | null {
  if (tag === bezug) return 'Heute';
  if (tag === verschiebe(bezug, -1)) return 'Gestern';
  if (tag === verschiebe(bezug, -2)) return 'Vorgestern';
  if (tag === verschiebe(bezug, 1)) return 'Morgen';
  return null;
}

/** Monat ist 1 bis 12. Liefert Wochen von Montag bis Sonntag, leere Felder sind null. */
export function monatsraster(jahr: number, monat: number): (Tag | null)[][] {
  const anzahl = new Date(jahr, monat, 0).getDate();
  const versatz = (new Date(jahr, monat - 1, 1).getDay() + 6) % 7;
  const felder: (Tag | null)[] = Array(versatz).fill(null);
  for (let t = 1; t <= anzahl; t++) felder.push(`${jahr}-${zwei(monat)}-${zwei(t)}`);
  while (felder.length % 7) felder.push(null);
  return Array.from({ length: felder.length / 7 }, (_, i) => felder.slice(i * 7, i * 7 + 7));
}

export const MONATE = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
