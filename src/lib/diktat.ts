import { vereineErgebnisse } from './diktattext';
import { baueText, type Abschnitt } from './satzzeichen';

/** Der genutzte Ausschnitt der Web Speech API. */
export interface Erkenner {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type Diktatfehler = 'browser' | 'gesperrt' | 'mikrofon' | 'offline' | 'dienst' | 'sprache' | 'stille';
export type Phase = 'startet' | 'hoert' | 'endet' | 'aus';

export const FEHLERTEXT: Record<Diktatfehler, string> = {
  browser: 'Dieser Browser kann nicht diktieren. Bitte öffne das Tagebuch in Chrome oder Edge. Schreiben geht wie gewohnt.',
  gesperrt:
    'Das Mikrofon ist gesperrt. Halte das Tagebuch-Symbol auf dem Startbildschirm gedrückt, tippe auf „App-Info“ und dann auf „Berechtigungen“. Im Browser geht es über das Symbol links neben der Adresse.',
  mikrofon: 'Es wurde kein Mikrofon gefunden, oder eine andere App verwendet es gerade.',
  offline: 'Zum Diktieren braucht das Handy Internet. Schreiben geht auch ohne.',
  dienst: 'Die Spracherkennung antwortet gerade nicht. Bitte versuche es gleich noch einmal. Schreiben geht wie gewohnt.',
  sprache: 'Diese Sprache wird hier nicht unterstützt. Bitte wähle in den Einstellungen eine andere.',
  stille: 'Das Diktat wurde beendet, weil länger nichts zu hören war.',
};

/** Übersetzt die Fehlerkennungen des Browsers. "no-speech" und "aborted" sind keine Fehler. */
export function fehlerAus(error: string, online: boolean): Diktatfehler | undefined {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'gesperrt';
  if (error === 'audio-capture') return 'mikrofon';
  if (error === 'network') return online ? 'dienst' : 'offline';
  if (error === 'language-not-supported') return 'sprache';
  return undefined;
}

export function holeErkenner(): (() => Erkenner) | null {
  const f = window as unknown as Record<string, (new () => Erkenner) | undefined>;
  const Klasse = f.SpeechRecognition ?? f.webkitSpeechRecognition;
  return Klasse ? () => new Klasse() : null;
}

interface Optionen {
  erzeuge: () => Erkenner;
  sprache: string;
  android: boolean;
  steuerwoerter: boolean;
  /** Punkte, Fragezeichen und einfache Kommas selbst setzen. */
  automatisch: boolean;
  /** Hinter der Schreibmarke folgt in derselben Zeile nichts mehr. */
  amZeilenende: boolean;
  istOnline: () => boolean;
  /** Text vor der Schreibmarke. */
  davor: string;
  onText: (bisMarke: string) => void;
  onPhase: (p: Phase, fehler?: Diktatfehler) => void;
}

const NEUSTART = 100;
/** So lange muss sich der Text nicht verändert haben, damit eine Pause als Satzende gelten kann. */
const SPRECHPAUSE = 1500;
const MAX_STILLE = 3 * 60_000;
const MAX_LEERLAEUFE = 5;
const WARTEN_AUF_ENDE = 2000;

/**
 * Ein Diktat aus beliebig vielen Erkennungssitzungen. Android beendet eine Sitzung nach jeder
 * Sprechpause, deshalb beginnt hier sofort die nächste.
 */
export class Diktat {
  private fest: Abschnitt[] = [];
  private sitzung: Abschnitt[] = [];
  private letzteAenderung = 0;
  private erkenner: Erkenner | null = null;
  private laeuft = false;
  private phase: Phase = 'aus';
  private leerlaeufe = 0;
  private zuletztGehoert = 0;
  private uhr: ReturnType<typeof setTimeout> | undefined;

  constructor(private o: Optionen) {}

  /** Muss direkt aus einem Antippen heraus aufgerufen werden. */
  starte(): void {
    if (!this.o.istOnline()) return this.schluss('offline');
    this.laeuft = true;
    this.zuletztGehoert = Date.now();
    this.setze('startet');
    this.neueSitzung();
  }

  /** Beendet das Diktat und wartet noch kurz auf das letzte Ergebnis. */
  beende(): void {
    if (!this.laeuft) return;
    this.laeuft = false;
    if (!this.erkenner) return this.fertig();
    this.setze('endet');
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => this.fertig(), WARTEN_AUF_ENDE);
    this.erkenner.stop();
  }

  /** Hört sofort auf. Der bisher angezeigte Text bleibt stehen, danach kommt nichts mehr. */
  brichAb(): void {
    if (this.phase !== 'aus') this.schluss();
  }

  private neueSitzung(): void {
    const r = this.o.erzeuge();
    const beginn = Date.now();
    let fehler: Diktatfehler | undefined;
    let gehoert = false;
    this.erkenner = r;
    r.lang = this.o.sprache;
    r.continuous = !this.o.android; // hat auf Android keine verlässliche Wirkung
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onstart = () => {
      if (this.erkenner === r && this.laeuft) this.setze('hoert');
    };
    r.onresult = (ev) => {
      if (this.erkenner !== r) return;
      gehoert = true;
      this.zuletztGehoert = Date.now();
      const alle = Array.from(ev.results);
      // Immer aus allen Ergebnissen neu zusammensetzen, nie anhängen: So kann nichts doppelt landen.
      const texte = alle.map((e) => e[0]?.transcript.trim() ?? '');
      this.uebernimm(this.o.android ? [vereineErgebnisse(texte, true)] : texte);
      const beenden = this.zeige();
      if (beenden && alle.at(-1)?.isFinal) this.beende();
    };
    r.onerror = ({ error }) => {
      if (this.erkenner === r) fehler ??= fehlerAus(error, this.o.istOnline());
    };
    r.onend = () => {
      if (this.erkenner !== r) return;
      this.erkenner = null;
      // Auch ein nur vorläufiges letztes Ergebnis behalten.
      const beenden = this.zeige();
      this.fest.push(...this.sitzung);
      this.sitzung = [];
      if (fehler) return this.schluss(fehler);
      if (!this.laeuft || beenden) return this.fertig();
      if (!this.o.istOnline()) return this.schluss('offline');
      if (Date.now() - this.zuletztGehoert > MAX_STILLE) return this.fertig('stille');
      this.leerlaeufe = !gehoert && Date.now() - beginn < 500 ? this.leerlaeufe + 1 : 0;
      if (this.leerlaeufe >= MAX_LEERLAEUFE) return this.schluss('dienst');
      this.uhr = setTimeout(() => this.neueSitzung(), NEUSTART * (1 + this.leerlaeufe * 3));
    };

    try {
      r.start();
    } catch {
      this.schluss('dienst');
    }
  }

  private uebernimm(texte: string[]): void {
    const jetzt = Date.now();
    const vorher = this.sitzung;
    this.sitzung = texte.map((roh, i) => ({ roh, pause: vorher[i]?.roh ? vorher[i].pause : jetzt - this.letzteAenderung >= SPRECHPAUSE }));
    if (this.sitzung.length !== vorher.length || this.sitzung.some((a, i) => a.roh !== vorher[i].roh)) this.letzteAenderung = jetzt;
  }

  private zeige(abschliessen = false): boolean {
    const { steuerwoerter, automatisch, sprache, davor, onText } = this.o;
    const abschnitte = [...this.fest, ...this.sitzung];
    if (!abschnitte.length) return false;
    const { text, beenden } = baueText(davor, abschnitte, { steuerwoerter, automatisch, englisch: sprache.startsWith('en'), abschliessen });
    onText(text);
    return beenden;
  }

  /** Geregeltes Ende: Der letzte Satz bekommt noch sein Satzzeichen. */
  private fertig(fehler?: Diktatfehler): void {
    if (this.o.automatisch && this.o.amZeilenende) this.zeige(true);
    this.schluss(fehler);
  }

  private schluss(fehler?: Diktatfehler): void {
    clearTimeout(this.uhr);
    this.laeuft = false;
    const r = this.erkenner;
    this.erkenner = null;
    r?.abort();
    this.setze('aus', fehler);
  }

  private setze(p: Phase, fehler?: Diktatfehler): void {
    if (this.phase === p && !fehler) return;
    this.phase = p;
    this.o.onPhase(p, fehler);
  }
}
