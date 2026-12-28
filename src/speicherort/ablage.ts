/** Gemeinsame Schnittstelle aller Speicherorte (Google Drive, später Ordner auf dem Computer oder OneDrive). */
export type Dateiart = 'kopf' | 'tag' | 'bild' | 'lesen' | 'beschaedigt';

export interface Datei {
  id: string;
  art: Dateiart;
  /** Tag ("2026-12-28") oder Kennung des Bildes, sonst leer. */
  schluessel: string;
  sha256: string;
  /** ISO-Zeitpunkt, an dem die Datei angelegt wurde. */
  erstellt: string;
  /** Prüfsumme des Inhalts ohne Zeitangabe, nur bei der Lesedatei. */
  kennzeichen?: string;
}

export interface Ablage {
  liste(): Promise<Datei[]>;
  lies(datei: Datei): Promise<Blob>;
  /** Legt eine Datei an oder ersetzt den Inhalt von "vorhanden". */
  schreibe(art: Dateiart, schluessel: string, inhalt: Blob, vorhanden?: Datei, kennzeichen?: string): Promise<Datei>;
  /** Behält eine unlesbare Datei unter anderem Namen. */
  stelleBeiseite(datei: Datei): Promise<void>;
  entferne(datei: Datei): Promise<void>;
}

export class AnmeldungNoetig extends Error {}
export class Offline extends Error {}
export class SpeicherVoll extends Error {}

export async function sha256(inhalt: string | Blob): Promise<string> {
  const bytes = typeof inhalt === 'string' ? new TextEncoder().encode(inhalt) : await inhalt.arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
