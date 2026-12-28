const SCHLUESSEL = 'tagebuch.sperre';
export const MIN_PIN = 4;
export const ZEITEN = { 0: 'Sofort', 1: 'Nach 1 Minute', 5: 'Nach 5 Minuten', 15: 'Nach 15 Minuten' } as const;
export type Minuten = keyof typeof ZEITEN;

/** So viele Fehlversuche sind frei. Danach wird die Wartezeit immer länger. */
const FREI = 3;
const WARTEN = [30, 60, 5 * 60, 15 * 60, 60 * 60].map((s) => s * 1000);
const STUNDE = 3600_000;
/** Ohne PIN und Code: Wartezeit, in der die Besitzerin den Versuch bemerken und abbrechen kann. */
export const FRIST = { google: STUNDE, ohne: 24 * STUNDE };
/** Die App hat selbst Galerie, Kamera-App oder Google geöffnet: kurze Abwesenheit sperrt nicht. */
const EIGENES_FENSTER = 2 * 60_000;

interface Daten {
  salz: string;
  runden: number;
  pin: string;
  code: string;
  nach: Minuten;
  finger?: string;
  fehl?: number;
  warteBis?: number;
  zuruecksetzenAb?: number;
}

// Ohne leicht verwechselbare Zeichen (0/O, 1/I/L).
const ZEICHEN = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function neuerCode(): string {
  let code = '';
  while (code.length < 12) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    // Zu große Werte verwerfen, sonst kämen manche Zeichen häufiger vor.
    if (n < 256 - (256 % ZEICHEN.length)) code += ZEICHEN[n % ZEICHEN.length];
  }
  return code.replace(/(.{4})(?=.)/g, '$1-');
}
const nurZeichen = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

const alsText = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const alsBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Absichtlich langsam, damit sich die PIN nicht schnell durchprobieren lässt. */
async function leiteAb(geheim: string, salz: string, runden: number): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(geheim), 'PBKDF2', false, ['deriveBits']);
  return alsText(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: alsBytes(salz), iterations: runden }, k, 256));
}

export type Pruefung = 'richtig' | 'falsch' | 'warten';

/**
 * Sichtschutz für dieses Gerät. Die Daten selbst sind nicht verschlüsselt: Wer das entsperrte Gerät technisch
 * untersucht oder Zugang zum Google-Konto hat, kommt trotzdem heran.
 */
export class Sperre {
  gesperrt: boolean;
  /** Seit der letzten Entsperrung wollte jemand die Sperre ohne PIN zurücksetzen. */
  versuchBemerkt = false;
  private d: Daten | null;
  private verlassen: number | null = null;
  private eigenesFenster = -Infinity;
  private zuhoerer = new Set<() => void>();

  constructor(
    private speicher: Storage,
    private runden = 600_000,
    private jetzt = () => Date.now(),
  ) {
    this.d = this.lies();
    this.gesperrt = this.an;
  }

  private lies(): Daten | null {
    try {
      return JSON.parse(this.speicher.getItem(SCHLUESSEL) ?? 'null');
    } catch {
      return null;
    }
  }

  /** Ein anderes Fenster hat die Sperre geändert oder einen Fehlversuch gezählt. */
  gleicheAn(schluessel: string | null): void {
    if (schluessel !== SCHLUESSEL && schluessel !== null) return;
    this.d = this.lies();
    if (!this.d) this.gesperrt = false;
    this.melde();
  }

  get an(): boolean {
    return !!this.d;
  }
  get nach(): Minuten {
    return this.d?.nach ?? 1;
  }
  get finger(): string | undefined {
    return this.d?.finger;
  }
  /** Millisekunden bis zum nächsten erlaubten Versuch. */
  get wartezeit(): number {
    return Math.max(0, (this.d?.warteBis ?? 0) - this.jetzt());
  }
  /** Millisekunden, bis zurückgesetzt werden darf. null: nicht angefragt. */
  get ruecksetzfrist(): number | null {
    return this.d?.zuruecksetzenAb === undefined ? null : Math.max(0, this.d.zuruecksetzenAb - this.jetzt());
  }

  beobachte = (fn: () => void): (() => void) => {
    this.zuhoerer.add(fn);
    return () => this.zuhoerer.delete(fn);
  };

  async richteEin(pin: string, code: string): Promise<void> {
    const salz = alsText(crypto.getRandomValues(new Uint8Array(16)));
    const [p, c] = await Promise.all([leiteAb(pin, salz, this.runden), leiteAb(nurZeichen(code), salz, this.runden)]);
    this.merke({ salz, runden: this.runden, pin: p, code: c, nach: 1 });
  }

  /** Zählt Fehlversuche, auch über einen Neustart hinweg. */
  async pruefe(pin: string): Promise<Pruefung> {
    const d = this.d!;
    if (this.wartezeit) return 'warten';
    // Schon vor der Prüfung zählen, damit Schließen der App keinen Freiversuch bringt.
    const fehl = (d.fehl ?? 0) + 1;
    const stufe = fehl - FREI;
    this.merke({ ...d, fehl, ...(stufe >= 0 && { warteBis: this.jetzt() + WARTEN[Math.min(stufe, WARTEN.length - 1)] }) });
    if ((await leiteAb(pin, d.salz, d.runden)) !== d.pin) return 'falsch';
    const { fehl: _, warteBis: __, ...rest } = this.d!;
    this.merke(rest);
    return 'richtig';
  }

  async pruefeCode(code: string): Promise<boolean> {
    return (await leiteAb(nurZeichen(code), this.d!.salz, this.d!.runden)) === this.d!.code;
  }

  async aenderePin(pin: string): Promise<void> {
    const d = this.d!;
    this.merke({ ...d, pin: await leiteAb(pin, d.salz, d.runden) });
  }
  setzeNach(nach: Minuten): void {
    this.merke({ ...this.d!, nach });
  }
  setzeFinger(finger: string | undefined): void {
    this.merke({ ...this.d!, finger });
  }
  schalteAus(): void {
    this.merke(null);
    this.entsperre();
  }

  entsperre(): void {
    if (this.d?.zuruecksetzenAb !== undefined) {
      const { zuruecksetzenAb: _, ...rest } = this.d;
      this.merke(rest);
      this.versuchBemerkt = true;
    }
    this.verlassen = null;
    this.setze(false);
  }
  bestaetigeVersuch(): void {
    this.versuchBemerkt = false;
    this.melde();
  }
  sperre(): void {
    if (this.an) this.setze(true);
  }

  /** Eine kürzere Frist ersetzt eine längere, nie umgekehrt. */
  frageRuecksetzenAn(frist: number): void {
    const ab = Math.min(this.jetzt() + frist, this.d!.zuruecksetzenAb ?? Infinity);
    this.merke({ ...this.d!, zuruecksetzenAb: ab });
  }

  erwarteEigenesFenster(): void {
    this.eigenesFenster = this.jetzt();
  }

  /** Die App ist nicht mehr zu sehen. */
  verlasse(): void {
    if (!this.an || this.gesperrt) return;
    this.verlassen = this.jetzt();
    if (this.nach === 0 && !this.wegenEigenemFenster()) this.setze(true);
  }
  /** Die App ist wieder zu sehen. */
  kehreZurueck(): void {
    if (this.verlassen === null) return;
    const weg = this.jetzt() - this.verlassen;
    const erlaubt = Math.max(this.nach * 60_000, this.wegenEigenemFenster() ? EIGENES_FENSTER : 0);
    this.verlassen = null;
    this.eigenesFenster = -Infinity;
    // Eine zurückgestellte Uhr zählt als zu lange weg.
    if (weg < 0 || weg >= erlaubt) this.sperre();
  }
  /** Zwischen dem Öffnen und dem Verschwinden der App vergehen höchstens ein paar Sekunden. */
  private wegenEigenemFenster = (): boolean => {
    const abstand = (this.verlassen ?? this.jetzt()) - this.eigenesFenster;
    return abstand >= 0 && abstand < 10_000;
  };

  private merke(d: Daten | null): void {
    this.d = d;
    if (d) this.speicher.setItem(SCHLUESSEL, JSON.stringify(d));
    else this.speicher.removeItem(SCHLUESSEL);
    this.melde();
  }
  private setze(gesperrt: boolean): void {
    if (this.gesperrt === gesperrt) return;
    this.gesperrt = gesperrt;
    this.melde();
  }
  private melde(): void {
    this.zuhoerer.forEach((fn) => fn());
  }
}
