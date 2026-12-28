import { bildpfad, KOPFDATEI, LESEDATEI, ORDNER } from '../daten/format';
import { AnmeldungNoetig, Offline, SpeicherVoll, type Ablage, type Datei, type Dateiart } from './ablage';

const API = 'https://www.googleapis.com/drive/v3';
const HOCHLADEN = 'https://www.googleapis.com/upload/drive/v3/files';
const FELDER = 'id,appProperties,sha256Checksum,createdTime';
const ORDNERTYP = 'application/vnd.google-apps.folder';
const VERSUCHE = 5;
/** So lange kann eine neue Datei in der Auflistung von Google noch fehlen. */
const NACHLAUF = 60_000;

interface Rohdatei {
  id: string;
  appProperties?: Record<string, string>;
  sha256Checksum?: string;
  createdTime?: string;
}

/**
 * Speichert im Drive des angemeldeten Kontos. Dateien werden an ihren verborgenen Merkmalen erkannt,
 * nicht am Namen: Umbenennen oder Verschieben in Drive schadet daher nicht.
 */
export class DriveAblage implements Ablage {
  private ordner = new Map<string, string>();
  private frisch = new Map<string, { datei: Datei; um: number }>();

  constructor(
    private token: () => string | null,
    private hole: typeof fetch = (...a) => fetch(...a),
    private warte = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)),
  ) {}

  async liste(): Promise<Datei[]> {
    const roh: Rohdatei[] = [];
    let seite = '';
    do {
      const p = new URLSearchParams({
        q: 'trashed = false', pageSize: '1000', spaces: 'drive', orderBy: 'createdTime',
        fields: `nextPageToken,files(${FELDER})`, ...(seite && { pageToken: seite }),
      });
      const antwort = (await (await this.frage(`${API}/files?${p}`)).json()) as { files: Rohdatei[]; nextPageToken?: string };
      roh.push(...antwort.files);
      seite = antwort.nextPageToken ?? '';
    } while (seite);

    this.ordner.clear();
    const dateien: Datei[] = [];
    for (const r of roh) {
      const art = r.appProperties?.art;
      const schluessel = r.appProperties?.schluessel ?? '';
      if (art === 'ordner') {
        // Haben zwei Geräte gleichzeitig angefangen, gilt überall der ältere Ordner.
        if (!this.ordner.has(schluessel)) this.ordner.set(schluessel, r.id);
      } else if (art) dateien.push(alsDatei(r));
    }
    for (const [id, f] of this.frisch) {
      if (Date.now() - f.um > NACHLAUF || dateien.some((d) => d.id === id)) this.frisch.delete(id);
      else dateien.push(f.datei);
    }
    return dateien;
  }

  async lies(datei: Datei): Promise<Blob> {
    return (await this.frage(`${API}/files/${datei.id}?alt=media`)).blob();
  }

  async schreibe(art: Dateiart, schluessel: string, inhalt: Blob, vorhanden?: Datei, kennzeichen?: string): Promise<Datei> {
    const angaben: Record<string, unknown> = { appProperties: { art, schluessel, ...(kennzeichen && { kennzeichen }) } };
    if (!vorhanden) {
      const [ordner, name] = platz(art, schluessel);
      Object.assign(angaben, { name, parents: [await this.ordnerFuer(ordner)] });
    }
    const grenze = `tagebuch-${crypto.randomUUID()}`;
    const koerper = new Blob([
      `--${grenze}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(angaben)}\r\n`,
      `--${grenze}\r\nContent-Type: ${inhalt.type || 'application/octet-stream'}\r\n\r\n`,
      inhalt,
      `\r\n--${grenze}--`,
    ]);
    const antwort = await this.frage(`${HOCHLADEN}${vorhanden ? `/${vorhanden.id}` : ''}?uploadType=multipart&fields=${FELDER}`, {
      method: vorhanden ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${grenze}` },
      body: koerper,
    });
    const datei = alsDatei((await antwort.json()) as Rohdatei);
    if (!vorhanden) this.frisch.set(datei.id, { datei, um: Date.now() });
    return datei;
  }

  async stelleBeiseite(datei: Datei): Promise<void> {
    await this.aendere(datei.id, { name: `${datei.schluessel || datei.art} (beschädigt).json`, appProperties: { art: 'beschaedigt' } });
  }

  /** In den Papierkorb. Google löscht dort nach 30 Tagen endgültig. */
  async entferne(datei: Datei): Promise<void> {
    await this.aendere(datei.id, { trashed: true });
    this.frisch.delete(datei.id);
  }

  async konto(): Promise<string> {
    const antwort = await this.frage(`${API}/about?fields=user(emailAddress)`);
    return ((await antwort.json()) as { user: { emailAddress: string } }).user.emailAddress;
  }

  private async aendere(id: string, angaben: object): Promise<void> {
    await this.frage(`${API}/files/${id}?fields=id`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(angaben),
    });
  }

  private async ordnerFuer(name: string): Promise<string> {
    const da = this.ordner.get(name);
    if (da) return da;
    const eltern = name && (await this.ordnerFuer(''));
    const antwort = await this.frage(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name || ORDNER, mimeType: ORDNERTYP, appProperties: { art: 'ordner', schluessel: name }, ...(eltern && { parents: [eltern] }),
      }),
    });
    const { id } = (await antwort.json()) as { id: string };
    this.ordner.set(name, id);
    return id;
  }

  private async frage(url: string, init: RequestInit = {}): Promise<Response> {
    for (let versuch = 1; ; versuch++) {
      const token = this.token();
      if (!token) throw new AnmeldungNoetig();
      let antwort: Response;
      try {
        antwort = await this.hole(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
      } catch {
        throw new Offline();
      }
      if (antwort.ok) return antwort;
      if (antwort.status === 401) throw new AnmeldungNoetig();
      const grund = await antwort.text();
      if (/storageQuotaExceeded/.test(grund)) throw new SpeicherVoll();
      const spaeter = antwort.status === 429 || antwort.status >= 500 || (antwort.status === 403 && /rate ?limit/i.test(grund));
      if (!spaeter || versuch === VERSUCHE) throw new Error(`Drive ${antwort.status}`);
      await this.warte(2 ** versuch * 500 + Math.random() * 500);
    }
  }
}

function alsDatei(r: Rohdatei): Datei {
  const { art, schluessel = '', kennzeichen } = r.appProperties ?? {};
  return { id: r.id, art: art as Dateiart, schluessel, sha256: r.sha256Checksum ?? '', erstellt: r.createdTime ?? '', ...(kennzeichen && { kennzeichen }) };
}

function platz(art: Dateiart, schluessel: string): [ordner: string, name: string] {
  if (art === 'tag') return ['tage', `${schluessel}.json`];
  if (art === 'bild') return ['bilder', bildpfad(schluessel).split('/')[1]];
  return ['', art === 'lesen' ? LESEDATEI : KOPFDATEI];
}
