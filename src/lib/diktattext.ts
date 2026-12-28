/** Nach diesen Wörtern ist "Punkt", "neue Zeile" usw. gewöhnlicher Text: "der Punkt ist ...". */
const BEGLEITER = new Set(
  `der die das den dem des ein eine einen einem einer eines kein keine keinen keinem keiner
   dieser diese diesen diesem dieses jeder jede jeden jedem jedes welcher welche welchen
   mein meine meinen meinem meiner dein deine deinen sein seine seinen seinem ihr ihre ihren ihrem unser unsere unseren
   am zum im vom beim ans ins wichtiger wichtigster springender wunder zweiter erster letzter nächster`.split(/\s+/),
);
const ZAHL = /^(\d{1,2}([:.]\d\d)?|ein|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|mitternacht)$/;

const kern = (wort = '') => wort.toLowerCase().replace(/[.,?!]+$/, '');

export interface Diktatstueck {
  text: string;
  /** "Diktat beenden" stand am Schluss. */
  beenden: boolean;
}

/** Setzt die Steuerwörter eines gesprochenen Stücks um. Andere Kommandos gibt es im Diktat nicht. */
export function wandleSteuerwoerter(roh: string): Diktatstueck {
  const w = roh.trim().split(/\s+/).filter(Boolean);
  let beenden = false;
  if (w.length >= 2 && kern(w.at(-2)) === 'diktat' && kern(w.at(-1)) === 'beenden' && !BEGLEITER.has(kern(w.at(-3)))) {
    beenden = true;
    w.splice(-2);
  }
  let text = '';
  let nachZeichen = false;
  for (let i = 0; i < w.length; i++) {
    const [a, b] = [kern(w[i]), kern(w[i + 1])];
    const frei = !BEGLEITER.has(kern(w[i - 1]));
    if (frei && a === 'neue' && b === 'zeile') {
      text = fuegeAn(text, '\n');
      i++;
    } else if (frei && a === 'neuer' && b === 'absatz') {
      text = fuegeAn(text, '\n\n');
      i++;
    } else if (frei && a === 'komma') {
      const dezimal = /^\d+$/.test(w[i - 1] ?? '') && /^\d+$/.test(b);
      text = fuegeAn(text, ',');
      if (dezimal) {
        text += w[++i];
        nachZeichen = false;
        continue;
      }
    } else if (frei && a === 'fragezeichen') {
      text = fuegeAn(text, '?');
    } else if (frei && a === 'punkt' && !(ZAHL.test(b) && (b === 'mitternacht' || kern(w[i + 2]) === 'uhr'))) {
      text = fuegeAn(text, '.');
    } else {
      // Großschreibung nur nach eigenen Satzzeichen, nicht nach Abkürzungen wie "usw." aus der Erkennung.
      text = !text || nachZeichen ? (text ? fuegeAn(text, w[i]) : w[i]) : `${text} ${w[i]}`;
      nachZeichen = false;
      continue;
    }
    nachZeichen = true;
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
