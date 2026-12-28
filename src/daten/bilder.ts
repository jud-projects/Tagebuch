import type { Bild } from './typen';

export const MAX_SEITE = 2000;
const MAX_VORSCHAU = 480;

export class BildNichtLesbar extends Error {}

export function eingepasst(breite: number, hoehe: number, max: number): { breite: number; hoehe: number } {
  const f = Math.min(1, max / Math.max(breite, hoehe));
  return { breite: Math.max(1, Math.round(breite * f)), hoehe: Math.max(1, Math.round(hoehe * f)) };
}

async function alsJpeg(quelle: ImageBitmap, max: number, qualitaet: number) {
  const { breite, hoehe } = eingepasst(quelle.width, quelle.height, max);
  const flaeche = document.createElement('canvas');
  flaeche.width = breite;
  flaeche.height = hoehe;
  const stift = flaeche.getContext('2d')!;
  // JPEG kennt keine Durchsichtigkeit.
  stift.fillStyle = '#fff';
  stift.fillRect(0, 0, breite, hoehe);
  stift.imageSmoothingQuality = 'high';
  stift.drawImage(quelle, 0, 0, breite, hoehe);
  const daten = await new Promise<Blob | null>((fertig) => flaeche.toBlob(fertig, 'image/jpeg', qualitaet));
  flaeche.width = 0; // gibt den Speicher sofort frei
  if (!daten) throw new BildNichtLesbar();
  return { daten, breite, hoehe };
}

/** Verkleinert ein Bild und dreht es richtig. Kameradaten wie der Aufnahmeort gehen dabei absichtlich nicht mit. */
export async function bereiteBildVor(datei: Blob, eintragId: string): Promise<Bild> {
  let quelle: ImageBitmap;
  try {
    quelle = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  } catch {
    throw new BildNichtLesbar();
  }
  try {
    const gross = await alsJpeg(quelle, MAX_SEITE, 0.85);
    const klein = await alsJpeg(quelle, MAX_VORSCHAU, 0.8);
    return { id: crypto.randomUUID(), eintragId, ...gross, vorschau: klein.daten };
  } finally {
    quelle.close();
  }
}
