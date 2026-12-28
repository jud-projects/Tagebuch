import { fehlerAus, type Diktatfehler, type Erkenner } from './diktat';
import { vereineErgebnisse } from './diktattext';

interface Optionen {
  erzeuge: () => Erkenner;
  sprache: string;
  android: boolean;
  istOnline: () => boolean;
  /** Vorläufiger Text während des Sprechens. */
  onText: (text: string) => void;
  /** Genau einmal, wenn fertig gesprochen wurde. */
  onFertig: (text: string) => void;
  onFehler: (f: Diktatfehler | 'nichts') => void;
}

/** Hört genau einmal zu, bis zur ersten Sprechpause. Für Suche und Kommandos, nie für Diktat. */
export function hoereEinmal(o: Optionen): { beende(): void; brichAb(): void } {
  let offen = true;
  let text = '';
  let fehler: Diktatfehler | undefined;
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const r = o.erzeuge();
  const schluss = (abbrechen = false) => {
    if (!offen) return;
    offen = false;
    clearTimeout(uhr);
    if (abbrechen) return r.abort();
    if (fehler) o.onFehler(fehler);
    else if (text) o.onFertig(text);
    else o.onFehler('nichts');
  };
  r.lang = o.sprache;
  r.continuous = false;
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.onresult = (ev) => {
    if (!offen) return;
    text = vereineErgebnisse(Array.from(ev.results, (e) => e[0]?.transcript ?? ''), o.android).replace(/[.,?!]+$/, '');
    o.onText(text);
  };
  r.onerror = ({ error }) => {
    fehler ??= fehlerAus(error, o.istOnline());
  };
  r.onend = () => schluss();
  if (!o.istOnline()) {
    fehler = 'offline';
    schluss();
  } else {
    try {
      r.start();
    } catch {
      fehler = 'dienst';
      schluss();
    }
  }
  return {
    beende() {
      if (!offen) return;
      uhr = setTimeout(() => {
        schluss();
        r.abort();
      }, 2000);
      r.stop();
    },
    brichAb: () => schluss(true),
  };
}
