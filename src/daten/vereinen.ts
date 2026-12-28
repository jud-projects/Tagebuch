import { zweiteFassung } from './einspielen';
import { inhaltVon } from './format';
import { groessterStand, type Eintrag, type Stand } from './typen';

export type Verhaeltnis = 'gleich' | 'neuer' | 'aelter' | 'getrennt';

/** Sagt, ob a aus b hervorgegangen ist, umgekehrt, oder ob beide unabhängig voneinander geändert wurden. */
export function vergleiche(a: Stand = {}, b: Stand = {}): Verhaeltnis {
  let mehr = false;
  let weniger = false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if ((a[k] ?? 0) > (b[k] ?? 0)) mehr = true;
    if ((a[k] ?? 0) < (b[k] ?? 0)) weniger = true;
  }
  return mehr ? (weniger ? 'getrennt' : 'neuer') : weniger ? 'aelter' : 'gleich';
}

/**
 * Führt zwei Stände desselben Eintrags zusammen. Das Ergebnis hängt nicht von der Reihenfolge ab,
 * damit jedes Gerät für sich zum gleichen Ergebnis kommt.
 */
export function vereine(a: Eintrag, b: Eintrag): { sieger: Eintrag; fassung: Eintrag | null } {
  const v = vergleiche(a.stand, b.stand);
  if (v === 'neuer') return { sieger: a, fassung: null };
  if (v === 'aelter') return { sieger: b, fassung: null };
  const [ia, ib] = [inhaltVon(a), inhaltVon(b)];
  if (v === 'gleich' && ia === ib) return { sieger: a, fassung: null };

  const stand = groessterStand(a.stand, b.stand);
  const aGewinnt =
    !!a.geloescht !== !!b.geloescht
      ? !a.geloescht // Geschriebenes geht vor, wenn anderswo gleichzeitig gelöscht wurde.
      : a.geaendert !== b.geaendert
        ? a.geaendert > b.geaendert
        : ia >= ib;
  const [sieger, alt] = aGewinnt ? [a, b] : [b, a];
  return { sieger: { ...sieger, stand }, fassung: alt.geloescht ? null : zweiteFassung(alt, sieger) };
}
