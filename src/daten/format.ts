import { gueltigerTag } from '../lib/zeitangabe';
import type { BildVerweis, Eintrag } from './typen';

/**
 * Aufbau eines Tagebuchs außerhalb der App, in der ZIP-Datei wie im Speicherort:
 *   Tagebuch/tagebuch.json          Formatversion
 *   Tagebuch/tage/2026-12-28.json   alle Einträge eines Tages
 *   Tagebuch/bilder/<id>.jpg        Bilder
 *   Tagebuch/Tagebuch zum Lesen.txt Kopie für Menschen, wird nie eingelesen
 */
export const FORMAT = 1;
export const ORDNER = 'Tagebuch';
export const KOPFDATEI = 'tagebuch.json';
export const LESEDATEI = 'Tagebuch zum Lesen.txt';
export const tagespfad = (tag: string) => `tage/${tag}.json`;
export const bildpfad = (id: string) => `bilder/${id}.jpg`;

export class FormatFehler extends Error {}
/** Die Daten stammen aus einer neueren App-Version und dürfen nicht halb verstanden werden. */
export class ZuNeu extends FormatFehler {}

export const kopfdatei = (): string => JSON.stringify({ format: FORMAT, app: 'Tagebuch' }, null, 2);

export function schreibeTag(tag: string, eintraege: Eintrag[]): string {
  const sortiert = [...eintraege].sort((a, b) => a.erstellt.localeCompare(b.erstellt) || a.id.localeCompare(b.id));
  return JSON.stringify({ format: FORMAT, tag, eintraege: sortiert }, null, 2);
}

export function nachTagen(eintraege: Eintrag[]): Map<string, Eintrag[]> {
  const tage = new Map<string, Eintrag[]>();
  for (const e of eintraege) tage.set(e.tag, [...(tage.get(e.tag) ?? []), e]);
  return tage;
}

type Roh = Record<string, unknown>;
const istObjekt = (x: unknown): x is Roh => typeof x === 'object' && x !== null && !Array.isArray(x);
const istId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,100}$/.test(x);
const istZahl = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const zeitpunkt = (x: unknown): string | null => {
  const n = typeof x === 'string' ? Date.parse(x) : NaN;
  return Number.isNaN(n) ? null : new Date(n).toISOString();
};

export function pruefeFormat(json: string): Roh {
  let x: unknown;
  try {
    x = JSON.parse(json);
  } catch {
    throw new FormatFehler();
  }
  if (!istObjekt(x) || !istZahl(x.format)) throw new FormatFehler();
  if (x.format > FORMAT) throw new ZuNeu();
  return x;
}

/** Liest eine Tagesdatei. Unbrauchbare Einträge werden gezählt, nicht verschwiegen. */
export function liesTag(json: string): { eintraege: Eintrag[]; unlesbar: number } {
  const x = pruefeFormat(json);
  if (!Array.isArray(x.eintraege)) throw new FormatFehler();
  const eintraege = x.eintraege.map(pruefeEintrag);
  const gut = eintraege.filter((e) => e !== null);
  return { eintraege: gut, unlesbar: eintraege.length - gut.length };
}

function pruefeEintrag(x: unknown): Eintrag | null {
  if (!istObjekt(x) || !istId(x.id) || typeof x.tag !== 'string' || typeof x.text !== 'string') return null;
  const t = /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.tag);
  if (!t || !gueltigerTag(Number(t[1]), Number(t[2]), Number(t[3]))) return null;
  const erstellt = zeitpunkt(x.erstellt);
  const geaendert = zeitpunkt(x.geaendert);
  if (!erstellt || !geaendert) return null;
  const e: Eintrag = {
    id: x.id,
    tag: x.tag,
    uhrzeit: typeof x.uhrzeit === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.uhrzeit) ? x.uhrzeit : '00:00',
    text: x.text,
    erstellt,
    geaendert,
  };
  const bilder = Array.isArray(x.bilder) ? x.bilder.map(pruefeBild).filter((b) => b !== null) : [];
  if (bilder.length) e.bilder = bilder;
  if (x.geloescht === true) e.geloescht = true;
  if (istId(x.fassungVon)) e.fassungVon = x.fassungVon;
  return e;
}

function pruefeBild(x: unknown): BildVerweis | null {
  if (!istObjekt(x) || !istId(x.id)) return null;
  const b: BildVerweis = { id: x.id, breite: istZahl(x.breite) ? x.breite : 0, hoehe: istZahl(x.hoehe) ? x.hoehe : 0 };
  if (typeof x.ort === 'string') b.ort = x.ort;
  if (typeof x.aufgenommen === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x.aufgenommen)) b.aufgenommen = x.aufgenommen;
  if (istObjekt(x.position) && istZahl(x.position.lat) && istZahl(x.position.lon)) b.position = { lat: x.position.lat, lon: x.position.lon };
  return b;
}
