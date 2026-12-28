import { fuegeAn, vereineErgebnisse, wandleSteuerwoerter } from './diktattext';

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
  istOnline: () => boolean;
  /** Text vor der Schreibmarke. */
  davor: string;
  onText: (bisMarke: string) => void;
  onPhase: (p: Phase, fehler?: Diktatfehler) => void;
}

const NEUSTART = 100;
const MAX_STILLE = 3 * 60_000;
const MAX_LEERLAEUFE = 5;
const WARTEN_AUF_ENDE = 2000;

/**
 * Ein Diktat aus beliebig vielen Erkennungssitzungen. Android beendet eine Sitzung nach jeder
 * Sprechpause, deshalb beginnt hier sofort die nächste.
 */
export class Diktat {
  private fest: string;
  private sitzung = '';
  private erkenner: Erkenner | null = null;
  private laeuft = false;
  private phase: Phase = 'aus';
  private leerlaeufe = 0;
  private zuletztGehoert = 0;
  private uhr: ReturnType<typeof setTimeout> | undefined;

  constructor(private o: Optionen) {
    this.fest = o.davor;
  }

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
    if (!this.erkenner) return this.schluss();
    this.setze('endet');
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => this.schluss(), WARTEN_AUF_ENDE);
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
      this.sitzung = vereineErgebnisse(alle.map((e) => e[0]?.transcript ?? ''), this.o.android);
      const beenden = this.zeige();
      if (beenden && alle.at(-1)?.isFinal) this.beende();
    };
    r.onerror = ({ error }) => {
      if (this.erkenner !== r) return;
      if (error === 'not-allowed' || error === 'service-not-allowed') fehler = 'gesperrt';
      else if (error === 'audio-capture') fehler = 'mikrofon';
      else if (error === 'network') fehler = this.o.istOnline() ? 'dienst' : 'offline';
      else if (error === 'language-not-supported') fehler = 'sprache';
      // "no-speech" und "aborted" sind normale Sprechpausen.
    };
    r.onend = () => {
      if (this.erkenner !== r) return;
      this.erkenner = null;
      // Auch ein nur vorläufiges letztes Ergebnis behalten.
      const beenden = this.zeige();
      this.fest = this.zusammen().text;
      this.sitzung = '';
      if (fehler) return this.schluss(fehler);
      if (!this.laeuft || beenden) return this.schluss();
      if (!this.o.istOnline()) return this.schluss('offline');
      if (Date.now() - this.zuletztGehoert > MAX_STILLE) return this.schluss('stille');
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

  private zusammen(): { text: string; beenden: boolean } {
    if (!this.o.steuerwoerter) return { text: fuegeAn(this.fest, this.sitzung), beenden: false };
    const { text, beenden } = wandleSteuerwoerter(this.sitzung);
    return { text: fuegeAn(this.fest, text), beenden };
  }

  private zeige(): boolean {
    const { text, beenden } = this.zusammen();
    this.o.onText(text);
    return beenden;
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
