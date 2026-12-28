import { inhaltVon } from './format';
import { groessterStand, naechsterStand, naechsterZeitpunkt, type Eintrag } from './typen';

export interface Einspielplan {
  schreiben: Eintrag[];
  /** Eintrag und die Bilder, die künftig zu ihm gehören. */
  umziehen: { bildId: string; eintragId: string }[];
  neu: number;
  aktualisiert: number;
  /** In der App ist der gleiche oder ein neuerer Stand vorhanden. */
  unveraendert: number;
  /** In der App gelöscht, in der Sicherung noch vorhanden. */
  geloescht: number;
  /** Zweite Fassungen, weil sich die Texte widersprechen. */
  fassungen: number;
}

/**
 * Legt fest, was beim Einlesen einer Sicherung geschieht. Grundsatz: Was gerade in der App steht, geht nie verloren,
 * und eine Sicherung löscht nichts.
 */
export function planeEinspielen(lokal: Eintrag[], sicherung: Eintrag[], geloeschteHolen: boolean): Einspielplan {
  const vorhanden = new Map(lokal.map((e) => [e.id, e]));
  const eindeutig = new Map<string, Eintrag>();
  for (const e of sicherung) {
    const anderer = eindeutig.get(e.id);
    if (!anderer || e.geaendert > anderer.geaendert) eindeutig.set(e.id, e);
  }
  const plan: Einspielplan = { schreiben: [], umziehen: [], neu: 0, aktualisiert: 0, unveraendert: 0, geloescht: 0, fassungen: 0 };

  for (const s of eindeutig.values()) {
    const l = vorhanden.get(s.id);
    if (!l) {
      plan.schreiben.push(s);
      if (!s.geloescht) plan.neu++;
    } else if (l.geloescht && !s.geloescht) {
      plan.geloescht++;
      if (geloeschteHolen) {
        const juenger = s.geaendert > l.geaendert ? s.geaendert : l.geaendert;
        plan.schreiben.push({ ...folgtAuf(l, s), geaendert: naechsterZeitpunkt(juenger) });
      }
    } else if (s.geloescht || s.geaendert <= l.geaendert) {
      if (!l.geloescht) plan.unveraendert++;
    } else {
      plan.schreiben.push(folgtAuf(l, s));
      plan.aktualisiert++;
      const fassung = zweiteFassung(l, s);
      if (fassung && !vorhanden.has(fassung.id)) {
        plan.schreiben.push(fassung);
        plan.umziehen.push(...(fassung.bilder ?? []).map((b) => ({ bildId: b.id, eintragId: fassung.id })));
        plan.fassungen++;
      }
    }
  }
  return plan;
}

/** Das Einlesen gilt als bewusste Änderung. Auch andere Geräte sollen den Stand übernehmen. */
const folgtAuf = (l: Eintrag, s: Eintrag): Eintrag => ({ ...s, stand: naechsterStand(groessterStand(l.stand, s.stand)) });

/** Kurze Prüfsumme (cyrb53). Unterscheidet Fassungen, die in derselben Millisekunde entstanden sind. */
function kurzzeichen(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Bewahrt auf, was beim Ersetzen von alt durch neu verloren ginge. Die Kennung ist auf jedem Gerät dieselbe. */
export function zweiteFassung(alt: Eintrag, neu: Eintrag): Eintrag | null {
  const bilder = (alt.bilder ?? []).filter((b) => !neu.bilder?.some((n) => n.id === b.id));
  const textFehlt = !!alt.text.trim() && !neu.text.includes(alt.text.trim());
  if (!textFehlt && !bilder.length) return null;
  const { bilder: _, geloescht: __, ...rest } = alt;
  return {
    ...rest,
    id: `${alt.id.slice(0, 60)}_${alt.geaendert.replace(/\D/g, '')}_${kurzzeichen(alt.id + inhaltVon(alt))}`,
    fassungVon: alt.id,
    ...(bilder.length && { bilder }),
  };
}
