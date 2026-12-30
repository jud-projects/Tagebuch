/** Nach diesen Wörtern ist "Punkt", "neue Zeile" usw. gewöhnlicher Text: "der Punkt ist ...". */
const BEGLEITER = new Set(
  `der die das den dem des ein eine einen einem einer eines kein keine keinen keinem keiner
   dieser diese diesen diesem dieses jeder jede jeden jedem jedes welcher welche welchen
   mein meine meinen meinem meiner dein deine deinen sein seine seinen seinem ihr ihre ihren ihrem unser unsere unseren
   am zum im vom beim ans ins wichtiger wichtigster springender wunder zweiter erster letzter nächster`.split(/\s+/),
);
/** Dasselbe auf Englisch: "a long period", "the new line". */
const ENGLISCHE_BEGLEITER = new Set(
  `the a an this that these those my your his her its our their no any every each another one
   long short first second third last next same whole trial time difficult hard busy quiet waiting`.split(/\s+/),
);
const ZAHL = /^(\d{1,2}([:.]\d\d)?|ein|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|mitternacht)$/;

const kern = (wort = '') => wort.toLowerCase().replace(/[.,?!]+$/, '');

export interface Diktatstueck {
  text: string;
  /** "Diktat beenden" stand am Schluss. */
  beenden: boolean;
}

/** Satzzeichen oder Umbruch und die Zahl der dafür gesprochenen Wörter. */
type Steuerzeichen = [zeichen: string, woerter: number] | null;

function deutschesZeichen(w: string[], i: number): Steuerzeichen {
  if (BEGLEITER.has(kern(w[i - 1]))) return null;
  const [a, b] = [kern(w[i]), kern(w[i + 1])];
  if (a === 'neue' && b === 'zeile') return ['\n', 2];
  if (a === 'neuer' && b === 'absatz') return ['\n\n', 2];
  if (a === 'komma') return [',', 1];
  if (a === 'fragezeichen') return ['?', 1];
  if (a === 'punkt' && !(ZAHL.test(b) && (b === 'mitternacht' || kern(w[i + 2]) === 'uhr'))) return ['.', 1];
  return null;
}

function englischesZeichen(w: string[], i: number): Steuerzeichen {
  if (ENGLISCHE_BEGLEITER.has(kern(w[i - 1]))) return null;
  const [a, b] = [kern(w[i]), kern(w[i + 1])];
  if (a === 'new' && b === 'line') return ['\n', 2];
  if (a === 'new' && b === 'paragraph') return ['\n\n', 2];
  if (a === 'comma') return [',', 1];
  if (a === 'question' && b === 'mark') return ['?', 2];
  if (a === 'full' && b === 'stop') return ['.', 2];
  if (a === 'period' && b !== 'of') return ['.', 1];
  return null;
}

function istDiktatEnde(w: string[], englisch: boolean): boolean {
  const [a, b] = [kern(w.at(-2)), kern(w.at(-1))];
  if (w.length < 2) return false;
  if (englisch) return (a === 'stop' || a === 'end') && b === 'dictation';
  return a === 'diktat' && b === 'beenden' && !BEGLEITER.has(kern(w.at(-3)));
}

/** Setzt die Steuerwörter eines gesprochenen Stücks um. Andere Kommandos gibt es im Diktat nicht. */
export function wandleSteuerwoerter(roh: string, englisch = false): Diktatstueck {
  const w = roh.trim().split(/\s+/).filter(Boolean);
  const beenden = istDiktatEnde(w, englisch);
  if (beenden) w.splice(-2);
  const zeichenAn = englisch ? englischesZeichen : deutschesZeichen;
  let text = '';
  let nachZeichen = false;
  for (let i = 0; i < w.length; i++) {
    const treffer = zeichenAn(w, i);
    if (!treffer) {
      // Großschreibung nur nach eigenen Satzzeichen, nicht nach Abkürzungen wie "usw." aus der Erkennung.
      text = !text || nachZeichen ? (text ? fuegeAn(text, w[i]) : w[i]) : `${text} ${w[i]}`;
      nachZeichen = false;
      continue;
    }
    const [zeichen, anzahl] = treffer;
    text = fuegeAn(text, zeichen);
    nachZeichen = true;
    if (!englisch && zeichen === ',' && /^\d+$/.test(w[i - 1] ?? '') && /^\d+$/.test(kern(w[i + 1]))) {
      text += w[++i]; // Dezimalzahl
      nachZeichen = false;
      continue;
    }
    i += anzahl - 1;
  }
  return { text, beenden };
}

/** Hängt Gesprochenes mit passendem Abstand und Großschreibung am Satzanfang an. */
export function fuegeAn(vorher: string, stueck: string): string {
  if (!stueck) return vorher;
  if (/^[.,?!]/.test(stueck)) return vorher.replace(/[ .,?!]+$/, '') + stueck;
  if (stueck.startsWith('\n')) return vorher.replace(/ +$/, '') + stueck;
  const satzanfang = /(^|[.?!]["“«)]*|\n)\s*$/.test(vorher) && !/(^|\s)\d{1,2}\.\s*$/.test(vorher);
  const text = satzanfang ? stueck.charAt(0).toLocaleUpperCase('de') + stueck.slice(1) : stueck;
  return vorher + (!vorher || /[\s(„»]$/.test(vorher) ? '' : ' ') + text;
}

/** Setzt den Diktattext vor den Rest hinter der Schreibmarke. */
export function setzeEin(bisMarke: string, nachMarke: string): { text: string; marke: number } {
  const luecke = nachMarke && !/\s$/.test(bisMarke) && !/^[\s.,;:?!)“«]/.test(nachMarke) && bisMarke ? ' ' : '';
  return { text: bisMarke + luecke + nachMarke, marke: bisMarke.length };
}

/**
 * Fasst die Ergebnisse einer Erkennungssitzung zusammen. Chrome auf Android liefert manchmal jeden
 * Zwischenstand als eigenes, wachsendes Ergebnis ("ich", "ich war", "ich war heute").
 */
export function vereineErgebnisse(ergebnisse: string[], android: boolean): string {
  let gesamt: string[] = [];
  for (const ergebnis of ergebnisse) {
    const neu = ergebnis.trim().split(/\s+/).filter(Boolean);
    if (!neu.length) continue;
    if (android && istFortschreibung(gesamt, neu)) gesamt = neu;
    else gesamt = [...gesamt, ...neu];
  }
  return gesamt.join(' ');
}

function istFortschreibung(alt: string[], neu: string[]): boolean {
  if (!alt.length || neu.length < alt.length) return false;
  let gleich = 0;
  while (gleich < alt.length && kern(alt[gleich]) === kern(neu[gleich])) gleich++;
  // Das letzte Wort war oft noch unvollständig, einzelne Wörter werden nachträglich verbessert.
  if (gleich === alt.length - 1 && kern(neu[gleich]).startsWith(kern(alt[gleich]))) return true;
  return gleich >= Math.ceil(alt.length / 2) && gleich > 0;
}
