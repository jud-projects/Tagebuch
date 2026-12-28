import type { Eintrag } from '../daten/typen';
import { verschiebe, type Tag } from './datum';

const ERSATZ: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** Kleinschreibung, ä = ae, ß = ss, ohne Akzente. */
export const normiere = (s: string): string =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöüß]/g, (z) => ERSATZ[z])
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

export const begriffe = (anfrage: string): string[] => [
  ...new Set(
    normiere(anfrage)
      .split(/\s+/)
      .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter(Boolean),
  ),
];

export interface Suchindex {
  eintrag: Eintrag;
  norm: string;
}

const ortsnamen = (e: Eintrag): string[] => (e.bilder ?? []).map((b) => b.ort ?? '').filter(Boolean);

/** Einmal vorbereitet, geht jede weitere Suche beim Tippen schnell. Neueste Einträge zuerst. */
export function baueIndex(eintraege: Eintrag[]): Suchindex[] {
  return [...eintraege]
    .sort((a, b) => b.tag.localeCompare(a.tag) || b.uhrzeit.localeCompare(a.uhrzeit) || b.erstellt.localeCompare(a.erstellt))
    .map((eintrag) => ({ eintrag, norm: normiere([eintrag.text, ...ortsnamen(eintrag)].join('\n')) }));
}

/** Findet Einträge, in denen alle Wörter vorkommen, auch als Wortteil. */
export function suche(index: Suchindex[], anfrage: string, zeitraum: { von?: Tag; bis?: Tag } = {}): Eintrag[] {
  const alle = begriffe(anfrage);
  if (!alle.length) return [];
  let { von, bis } = zeitraum;
  if (von && bis && von > bis) [von, bis] = [bis, von];
  return index
    .filter(({ eintrag, norm }) => (!von || eintrag.tag >= von) && (!bis || eintrag.tag <= bis) && alle.every((b) => norm.includes(b)))
    .map((i) => i.eintrag);
}

export interface Teil {
  text: string;
  treffer: boolean;
}

/** Zerlegt Text in getroffene und übrige Teile. Die Stellen beziehen sich auf den Originaltext. */
export function markiere(original: string, alle: string[]): Teil[] {
  const text = original.normalize('NFC');
  let norm = '';
  const stelle: number[] = []; // Position im Text zu jedem Zeichen von norm
  let p = 0;
  for (const zeichen of text) {
    const n = normiere(zeichen);
    for (let i = 0; i < n.length; i++) stelle.push(p);
    norm += n;
    p += zeichen.length;
  }
  stelle.push(p);

  const getroffen = new Uint8Array(text.length);
  for (const b of alle) {
    for (let i = norm.indexOf(b); i >= 0; i = norm.indexOf(b, i + 1)) {
      const letztes = stelle[i + b.length - 1];
      getroffen.fill(1, stelle[i], letztes + String.fromCodePoint(text.codePointAt(letztes)!).length);
    }
  }
  const teile: Teil[] = [];
  for (let i = 0, von = 0; i < text.length; i++) {
    if (i + 1 < text.length && getroffen[i + 1] === getroffen[von]) continue;
    teile.push({ text: text.slice(von, i + 1), treffer: !!getroffen[von] });
    von = i + 1;
  }
  return teile;
}

const DAVOR = 50;
const LAENGE = 170;

/** Kurzer Ausschnitt rund um den ersten Treffer. Steht er nur in einem Bildort, wird dieser gezeigt. */
export function ausschnitt(e: Eintrag, anfrage: string): Teil[] {
  const alle = begriffe(anfrage);
  const trifft = (s: string) => alle.some((b) => normiere(s).includes(b));
  if (!trifft(e.text)) {
    const ort = ortsnamen(e).find(trifft);
    if (ort) return [{ text: 'Foto: ', treffer: false }, ...markiere(ort, alle)];
  }
  const text = e.text.normalize('NFC').replace(/\s/g, ' ');
  const teile = markiere(text, alle);
  let erster = 0;
  for (const t of teile) {
    if (t.treffer) break;
    erster += t.text.length;
  }
  if (erster >= text.length) erster = 0;
  const treffende = erster + (teile.find((t) => t.treffer)?.text.length ?? 0);

  let von = Math.max(0, erster - DAVOR);
  if (von > 0) {
    const luecke = text.indexOf(' ', von);
    von = luecke >= 0 && luecke < erster ? luecke + 1 : erster;
  }
  let bis = Math.min(text.length, Math.max(von + LAENGE, treffende));
  if (bis < text.length) {
    const luecke = text.lastIndexOf(' ', bis);
    if (luecke >= treffende) bis = luecke;
  }
  const ergebnis = markiere(text.slice(von, bis), alle);
  if (von > 0) ergebnis.unshift({ text: '… ', treffer: false });
  if (bis < text.length) ergebnis.push({ text: ' …', treffer: false });
  return ergebnis;
}

export const ZEITRAEUME = {
  alles: 'Gesamte Zeit',
  monat: 'Letzte 30 Tage',
  jahr: 'Dieses Jahr',
  vorjahr: 'Letztes Jahr',
  eigen: 'Von … bis …',
} as const;
export type Zeitraumart = keyof typeof ZEITRAEUME;

export interface Suchanfrage {
  text: string;
  art: Zeitraumart;
  von: Tag | '';
  bis: Tag | '';
}

export const LEERE_SUCHE: Suchanfrage = { text: '', art: 'alles', von: '', bis: '' };

export function zeitraumVon(a: Suchanfrage, heute: Tag): { von?: Tag; bis?: Tag } {
  const jahr = Number(heute.slice(0, 4));
  switch (a.art) {
    case 'monat':
      return { von: verschiebe(heute, -30), bis: heute };
    case 'jahr':
      return { von: `${jahr}-01-01`, bis: `${jahr}-12-31` };
    case 'vorjahr':
      return { von: `${jahr - 1}-01-01`, bis: `${jahr - 1}-12-31` };
    case 'eigen':
      return { von: a.von || undefined, bis: a.bis || undefined };
    default:
      return {};
  }
}
