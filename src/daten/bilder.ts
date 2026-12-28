import { tagVon, uhrzeitVon } from '../lib/datum';
import { liesKameradaten } from '../lib/kameradaten';
import { ortsname } from '../lib/orte';
import type { Bild, BildVerweis } from './typen';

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

/** Exif steht am Dateianfang, das ganze Foto muss dafür nicht gelesen werden. */
const KOPF = 256 * 1024;

/**
 * Verkleinert ein Bild und dreht es richtig. Aufnahmezeit und Aufnahmeort kommen in den
 * Verweis (für die Bildunterschrift), die Bilddatei selbst enthält sie nicht mehr.
 */
export async function bereiteBildVor(
  datei: Blob,
  eintragId: string,
  ebenAufgenommen: boolean,
): Promise<{ bild: Bild; verweis: BildVerweis }> {
  let quelle: ImageBitmap;
  try {
    quelle = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  } catch {
    throw new BildNichtLesbar();
  }
  try {
    const gross = await alsJpeg(quelle, MAX_SEITE, 0.85);
    const klein = await alsJpeg(quelle, MAX_VORSCHAU, 0.8);
    const kamera = liesKameradaten(await datei.slice(0, KOPF).arrayBuffer());
    if (ebenAufgenommen && !kamera.aufgenommen) {
      const jetzt = new Date();
      kamera.aufgenommen = `${tagVon(jetzt)}T${uhrzeitVon(jetzt)}`;
    }
    const ort = kamera.position && (await ortsname(kamera.position));
    const id = crypto.randomUUID();
    return {
      bild: { id, eintragId, daten: gross.daten, vorschau: klein.daten },
      verweis: { id, breite: gross.breite, hoehe: gross.hoehe, ...kamera, ...(ort && { ort }) },
    };
  } finally {
    quelle.close();
  }
}

export async function erzeugeVorschau(bild: Blob): Promise<Blob> {
  const quelle = await createImageBitmap(bild);
  try {
    return (await alsJpeg(quelle, MAX_VORSCHAU, 0.8)).daten;
  } finally {
    quelle.close();
  }
}
