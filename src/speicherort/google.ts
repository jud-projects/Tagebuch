export const KENNUNG: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const RECHT = 'https://www.googleapis.com/auth/drive.file';
const SCHLUESSEL = 'tagebuch.google';

interface TokenAntwort { access_token?: string; expires_in?: number | string; scope?: string; error?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void }
interface GoogleBibliothek {
  accounts: { oauth2: { initTokenClient(o: {
    client_id: string; scope: string; callback(a: TokenAntwort): void; error_callback(f: { type: string }): void;
  }): TokenClient } };
}
declare const google: GoogleBibliothek | undefined;

/** Grund, warum die Anmeldung nicht geklappt hat. */
export class AnmeldungGescheitert extends Error {
  constructor(readonly grund: 'fenster' | 'abgebrochen' | 'rechte') {
    super(grund);
  }
}

interface Gemerkt { konto?: string; token?: string; bis?: number }

/**
 * Anmeldung über Googles eigenes Fenster. Der Zugang gilt etwa eine Stunde und reicht nur für Dateien,
 * die diese App selbst angelegt hat. Ein Passwort bekommt die App nie zu sehen.
 */
export class GoogleAnmeldung {
  private g: Gemerkt;
  private laden: Promise<void> | null = null;
  private client: TokenClient | null = null;
  private antwort: { ok: (a: TokenAntwort) => void; fehler: (f: Error) => void } | null = null;

  constructor(private speicher: Storage = localStorage) {
    try {
      this.g = JSON.parse(speicher.getItem(SCHLUESSEL) ?? '{}');
    } catch {
      this.g = {};
    }
  }

  get konto(): string | undefined {
    return this.g.konto;
  }
  get bereit(): boolean {
    return !!this.client;
  }
  /** Millisekunden, die der Zugang noch gilt. */
  get rest(): number {
    return this.g.token ? (this.g.bis ?? 0) - Date.now() : 0;
  }
  token = (): string | null => (this.rest > 0 ? this.g.token! : null);

  /** Lädt Googles Anmeldung. Geschieht nur, wenn Google Drive gewählt ist. */
  lade(): Promise<void> {
    return (this.laden ??= new Promise<void>((ok, fehler) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => {
        this.client = google!.accounts.oauth2.initTokenClient({
          client_id: KENNUNG,
          scope: RECHT,
          callback: (a) => this.antwort?.ok(a),
          error_callback: (f) => this.antwort?.fehler(new AnmeldungGescheitert(f.type === 'popup_failed_to_open' ? 'fenster' : 'abgebrochen')),
        });
        ok();
      };
      s.onerror = () => {
        s.remove();
        this.laden = null;
        fehler(new Error('Google nicht erreichbar'));
      };
      document.head.append(s);
    }));
  }

  /** Muss direkt beim Antippen aufgerufen werden, sonst blockiert der Browser das Fenster. */
  async melde(): Promise<void> {
    this.antwort?.fehler(new AnmeldungGescheitert('abgebrochen'));
    // Auf dem Handy öffnet Google einen eigenen Tab. Kommt man ohne Antwort zurück, wurde er geschlossen.
    const zurueck = () =>
      document.visibilityState === 'visible' && setTimeout(() => this.antwort?.fehler(new AnmeldungGescheitert('abgebrochen')), 5000);
    document.addEventListener('visibilitychange', zurueck);
    const a = await new Promise<TokenAntwort>((ok, fehler) => {
      this.antwort = { ok, fehler };
      this.client!.requestAccessToken(this.g.konto ? { prompt: '', login_hint: this.g.konto } : { prompt: 'select_account' });
    }).finally(() => {
      this.antwort = null;
      document.removeEventListener('visibilitychange', zurueck);
    });
    if (a.error || !a.access_token) throw new AnmeldungGescheitert('abgebrochen');
    if (!(a.scope ?? '').split(' ').includes(RECHT)) throw new AnmeldungGescheitert('rechte');
    // Eine Minute Reserve, damit der Zugang nicht mitten in einer Anfrage abläuft.
    this.merke({ ...this.g, token: a.access_token, bis: Date.now() + (Number(a.expires_in) - 60) * 1000 });
  }

  setzeKonto(konto: string): void {
    this.merke({ ...this.g, konto });
  }
  verwirfToken(): void {
    this.merke({ konto: this.g.konto });
  }
  vergiss(): void {
    this.merke({});
  }
  private merke(g: Gemerkt): void {
    this.g = g;
    this.speicher.setItem(SCHLUESSEL, JSON.stringify(g));
  }
}
