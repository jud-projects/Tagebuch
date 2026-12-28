import type { BildVerweis } from '../daten/typen';
import { datumLang } from './datum';

const zahl = (n: number) => Math.abs(n).toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const aufnahmetag = (b: BildVerweis): string => (b.aufgenommen ? datumLang(b.aufgenommen.slice(0, 10)) : '');

export const aufnahmezeit = (b: BildVerweis): string =>
  b.aufgenommen ? `${aufnahmetag(b)}, ${b.aufgenommen.slice(11)} Uhr` : '';

/** Der Ortsname, ersatzweise die Koordinaten. Ein bewusst geleerter Ort ('') bleibt leer. */
export function aufnahmeort(b: BildVerweis): string {
  if (b.ort !== undefined) return b.ort;
  if (!b.position) return '';
  const { lat, lon } = b.position;
  return `${zahl(lat)}° ${lat < 0 ? 'S' : 'N'}, ${zahl(lon)}° ${lon < 0 ? 'W' : 'O'}`;
}
