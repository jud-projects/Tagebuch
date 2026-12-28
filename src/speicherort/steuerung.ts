import type { Datenbank } from '../daten/datenbank';
import { erzeugeVorschau } from '../daten/bilder';
import { diktiertGerade } from '../lib/ruhe';
import { Abgleich, Besetzt, statusZu, type Abgleichstatus } from './abgleich';
import { DriveAblage } from './drive';
import { AnmeldungGescheitert, GoogleAnmeldung, KENNUNG } from './google';

export type Ort = 'geraet' | 'drive';
export type Ortstatus = 'aus' | Abgleichstatus;

const SCHLUESSEL = 'tagebuch.speicherort';
const NACH_AENDERUNG = 4000;
const REGELMAESSIG = 2 * 60_000;
const NEUER_VERSUCH = 60_000;
/** Vorher erneuern, damit der Zugang nicht mitten im Schreiben endet. */
const VORLAUF = 5 * 60_000;
const PAUSE_NACH_ABBRUCH = 10 * 60_000;

export class FalschesKonto extends Error {}

/** Sorgt dafür, dass der Abgleich von selbst läuft: beim Öffnen, nach Änderungen, bei Rückkehr und regelmäßig. */
export class Speicherort {
  readonly driveMoeglich = !!KENNUNG;
  ort: Ort | null;
  status: Ortstatus = 'aus';
  private anmeldung = new GoogleAnmeldung();
  private ablage = new DriveAblage(this.anmeldung.token);
  private abgleich: Abgleich;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private laeuft = false;
  private nochmal = false;
  private naechsterVersuch = 0;
  private zuhoerer = new Set<() => void>();

  constructor(
    db: Datenbank,
    sichere: () => Promise<unknown>,
    nachNeuem: () => void,
    /** Googles Fenster verdeckt gleich die App. */
    private vorFenster: () => void = () => {},
  ) {
    const g = localStorage.getItem(SCHLUESSEL);
    this.ort = g === 'geraet' || (g === 'drive' && this.driveMoeglich) ? g : null;
    this.abgleich = new Abgleich(db, this.ablage, { sichere, nachNeuem, vorschau: erzeugeVorschau, besetzt: diktiertGerade });
    window.addEventListener('online', () => this.plane(0));
    window.addEventListener('offline', () => this.ort === 'drive' && this.setze('offline'));
    document.addEventListener('visibilitychange', () => this.plane(0));
    document.addEventListener('click', this.beimAntippen);
    setInterval(() => document.visibilityState === 'visible' && this.plane(0), REGELMAESSIG);
    this.plane(0);
  }

  get konto(): string | undefined {
    return this.anmeldung.konto;
  }

  beobachte = (fn: () => void): (() => void) => {
    this.zuhoerer.add(fn);
    return () => this.zuhoerer.delete(fn);
  };

  nachAenderung(): void {
    if (this.ort !== 'drive') return;
    if (this.status === 'fertig') this.setze('laeuft');
    this.plane(NACH_AENDERUNG);
  }

  plane(ms: number): void {
    if (this.ort !== 'drive') return;
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => void this.lauf(), ms);
  }

  waehleGeraet(): void {
    clearTimeout(this.uhr);
    this.anmeldung.vergiss();
    this.waehle('geraet');
    this.setze('aus');
  }

  ladeAnmeldung = (): Promise<void> => this.anmeldung.lade();

  /** Direkt beim Antippen aufrufen. Beim ersten Mal wählt man das Konto, danach muss es dasselbe bleiben. */
  async verbinde(): Promise<void> {
    this.vorFenster();
    await this.anmeldung.melde();
    try {
      const konto = await this.ablage.konto();
      if (this.anmeldung.konto && this.anmeldung.konto !== konto) throw new FalschesKonto(konto);
      this.anmeldung.setzeKonto(konto);
    } catch (fehler) {
      this.anmeldung.verwirfToken();
      throw fehler;
    }
    this.naechsterVersuch = 0;
    if (this.ort !== 'drive') this.waehle('drive');
    this.setze('laeuft');
    this.plane(0);
  }

  /**
   * Google erlaubt das Erneuern nur nach einem Antippen. Deshalb hängt es sich an den nächsten Knopf,
   * der sowieso benutzt wird und das kurz aufgehende Fenster verträgt (Merkmal "data-erneuern").
   */
  private beimAntippen = (ev: MouseEvent): void => {
    if (this.ort !== 'drive' || !navigator.onLine || this.anmeldung.rest > VORLAUF || Date.now() < this.naechsterVersuch) return;
    if (!this.anmeldung.bereit || diktiertGerade() || !(ev.target as Element).closest?.('[data-erneuern]')) return;
    this.naechsterVersuch = Date.now() + PAUSE_NACH_ABBRUCH;
    this.verbinde().catch((fehler) => {
      if (this.anmeldung.token()) return; // der bisherige Zugang gilt noch
      this.setze(fehler instanceof AnmeldungGescheitert || fehler instanceof FalschesKonto ? 'anmeldung' : statusZu(fehler));
    });
  };

  private async lauf(): Promise<void> {
    if (this.laeuft) {
      this.nochmal = true;
      return;
    }
    if (!navigator.onLine) return this.setze('offline');
    if (this.anmeldung.rest < VORLAUF) this.anmeldung.lade().catch(() => {});
    if (!this.anmeldung.token()) return this.setze('anmeldung');
    if (diktiertGerade()) return this.plane(NACH_AENDERUNG);
    this.laeuft = true;
    this.nochmal = false;
    this.setze('laeuft');
    let weiter: number | null = null;
    try {
      await navigator.locks.request('tagebuch-abgleich', async () => {
        const rest = await this.abgleich.lauf();
        if (rest) weiter = rest;
      });
      if (this.istDrive()) this.setze(this.nochmal ? 'laeuft' : 'fertig');
    } catch (fehler) {
      if (!this.istDrive()) return;
      if (fehler instanceof Besetzt) weiter = NACH_AENDERUNG;
      else {
        const s = statusZu(fehler);
        if (s === 'anmeldung') this.anmeldung.verwirfToken();
        if (s === 'fehler') console.error(fehler);
        this.setze(s);
        weiter = s === 'anmeldung' ? null : NEUER_VERSUCH;
      }
    } finally {
      this.laeuft = false;
    }
    if (this.nochmal) this.plane(NACH_AENDERUNG);
    else if (weiter !== null) this.plane(weiter);
  }

  private istDrive = (): boolean => this.ort === 'drive';

  private waehle(ort: Ort): void {
    this.ort = ort;
    localStorage.setItem(SCHLUESSEL, ort);
    this.zuhoerer.forEach((fn) => fn());
  }

  private setze(s: Ortstatus): void {
    if (this.status === s) return;
    this.status = s;
    this.zuhoerer.forEach((fn) => fn());
  }
}
