import { verschiebe, type Tag } from './datum';
import { normiere } from './suche';
import { liesZeit } from './zeitangabe';

export type Kommando =
  | { art: 'neu'; tag?: Tag }
  | { art: 'tag'; tag: Tag }
  | { art: 'naechster' | 'vorheriger' | 'kalender' | 'loeschen' | 'hilfe' }
  | { art: 'suche'; text: string }
  | { art: 'bild'; kamera: boolean };

export const BEISPIELE = [
  ['Neuer Eintrag', 'legt einen Eintrag an und beginnt das Diktat'],
  ['Zeig mir gestern', 'auch „heute“, „vorgestern“ oder „letzten Montag“'],
  ['Zeig mir den 12. März', 'auch mit Jahr'],
  ['Nächster Tag', 'oder „Vorheriger Tag“'],
  ['Suche nach Urlaub', 'auch „Fotos aus Italien“'],
  ['Öffne den Kalender', ''],
  ['Bild hinzufügen', 'oder „Foto machen“'],
  ['Eintrag löschen', 'fragt immer noch einmal nach'],
  ['Hilfe', 'zeigt diese Liste'],
] as const;

/** Höflichkeiten und Beiwerk, das am Kommando nichts ändert. */
const BEIWERK = new Set('bitte mal mir doch jetzt gleich nochmal noch hey hallo tagebuch ich moechte will wuerde gern gerne kannst koenntest du einmal'.split(' '));
const ZEIGEN = new Set(
  `zeig zeige zeigen anzeigen geh gehe gehen spring springe oeffne oeffnen wechsle wechsel wechseln blaetter blaettere schau
   lies was war habe hab gemacht geschrieben erlebt passiert ist zurueck zu zum zur auf den der die das dem tag datum eintrag eintraege vom von an am`.split(/\s+/),
);

/** Erkennt ein gesprochenes Kommando über feste Regeln. Unklares ergibt null, geraten wird nicht. */
export function erkenneKommando(roh: string, heute: Tag): Kommando | null {
  const original = roh.trim().split(/\s+/).map((x) => x.replace(/[,?!]+$|\.+$/g, '')).filter(Boolean);
  const alle = original.map((x) => normiere(x).replace(/[^\p{L}\p{N}.]/gu, ''));
  const behalten = alle.map((_, i) => i).filter((i) => !BEIWERK.has(alle[i]));
  const w = behalten.map((i) => alle[i]);
  const s = w.join(' ');
  if (!s) return null;
  const hat = (r: RegExp) => r.test(s);

  if (hat(/^(hilfe|hilf|hilfe anzeigen|zeige? hilfe|oeffne (die )?hilfe)$|^was (kann|darf) sagen$|^(welche|zeige?( die| alle)?) (kommandos|befehle)( gibt es)?$/)) return { art: 'hilfe' };

  const bild = /\b(bild|bilder|foto|fotos)\b/;
  if (hat(/\b(loesche|loeschen|entferne|entfernen)\b/)) {
    return hat(/^((den|diesen|einen) )?(letzten )?eintrag (loeschen|entfernen)$|^(loesche|entferne) (den |diesen |einen )?eintrag$/) ? { art: 'loeschen' } : null;
  }

  // Suche vor allem Übrigen: Danach darf jedes Wort kommen, auch "Kalender" oder "Foto".
  const suche = /^(suchen? nach|suchen? (?!nach\b)|nach (?=.+ suchen$)|finden? |wo steht (etwas )?(ueber|von)?|zeige? (alle )?(eintraege|eintrag) (ueber|mit|zu|von) )/.exec(s);
  if (suche || hat(/^zeige? (alle )?(meine |die )?(bilder|fotos)\b/)) {
    let ab = suche ? suche[0].trim().split(' ').length : 1;
    let bis = w.length;
    if (suche?.[0].startsWith('nach')) bis--;
    // "Suche den Eintrag über Oma" und "Finde alles über Oma" meinen "Oma".
    while (ab < bis - 1 && /^(den|die|das|alle|alles|einen|eintrag|eintraege|ueber|nach)$/.test(w[ab])) ab++;
    const text = original.slice(behalten[ab], bis > ab ? behalten[bis - 1] + 1 : 0).join(' ');
    return text ? { art: 'suche', text } : null;
  }

  if (hat(/\bneue[rnsm]? (tagebuch)?eintrag\b|\beintrag (erstellen|anlegen|schreiben|beginnen|hinzufuegen|machen)$|^(etwas )?(aufschreiben|schreiben|diktieren)$|^(diktat (starten|beginnen)|starte (das )?diktat)$/)) {
    const i = w.findIndex((x) => /^(eintrag|tagebucheintrag)$/.test(x));
    const rest = w.slice(i + 1).filter((x) => !/^(fuer|erstellen|anlegen|schreiben|beginnen|hinzufuegen|machen)$/.test(x));
    if (i < 0 || !rest.length) return { art: 'neu' };
    const tag = einzelnerTag(rest, heute);
    return tag ? { art: 'neu', tag } : null;
  }

  if (hat(bild)) {
    if (hat(/\b(machen|mache?|aufnehmen|knipsen|schiessen|schiesse?)\b|^nimm .* auf$/)) return { art: 'bild', kamera: true };
    if (hat(/\b(hinzufuegen|hinzu|einfuegen|ein|anhaengen|auswaehlen|waehlen|neues)\b/)) return { art: 'bild', kamera: false };
    return null;
  }
  if (hat(/^((oeffne|starte) (die )?)?kamera( oeffnen| starten)?$/)) return { art: 'bild', kamera: true };

  if (hat(/^((oeffne|zeige?|geh|gehe|zum|zu) )*((den|dem|zum) )?(kalender|monatsansicht|monatsuebersicht)( (oeffnen|zeigen|anzeigen))?$/)) return { art: 'kalender' };

  const los = '^((geh|gehe|zeige?|blaettere?|spring|springe) )?((zum|den|ein|einen|am) )?';
  if (new RegExp(`${los}((naechste[rn]?|folgende[rn]?) tag|tag (weiter|vor|spaeter|danach)|weiter)$`).test(s)) return { art: 'naechster' };
  if (new RegExp(`${los}((vorherige[rn]?|vorige[rn]?|voriger|letzte[rn]?) tag|tag (zurueck|vorher|davor|frueher)|zurueck)$`).test(s)) return { art: 'vorheriger' };

  const zeit = w.slice();
  // Vorn und hinten alles entfernen, was nur "zeig mir" heißt. In der Mitte bleibt die Zeitangabe unangetastet.
  let anfang = 0;
  while (anfang < zeit.length && ZEIGEN.has(zeit[anfang])) anfang++;
  let ende = zeit.length;
  while (ende > anfang && ZEIGEN.has(zeit[ende - 1])) ende--;
  const rest = zeit.slice(anfang, ende);
  const tag = einzelnerTag(rest, heute);
  if (tag) return { art: 'tag', tag };
  // Ein ganzer Zeitraum ("letzte Woche") passt nicht in die Tagesansicht, wohl aber in die Suche.
  const raum = liesZeit(rest, 0, heute);
  if (raum && raum.laenge === rest.length) return { art: 'suche', text: original.slice(behalten[anfang], behalten[ende - 1] + 1).join(' ') };
  return null;
}

function einzelnerTag(w: string[], heute: Tag): Tag | null {
  if (w.length === 1 && w[0] === 'morgen') return verschiebe(heute, 1);
  if (w.length === 1 && w[0] === 'uebermorgen') return verschiebe(heute, 2);
  // "den 12." ohne Monat: der jüngste solche Tag.
  if (w.length === 1 && /^\d{1,2}$/.test(w[0])) {
    const n = Number(w[0]);
    for (let i = 0; n >= 1 && n <= 31 && i < 62; i++) {
      const t = verschiebe(heute, -i);
      if (Number(t.slice(8)) === n) return t;
    }
    return null;
  }
  const z = liesZeit(w, 0, heute);
  return z && z.laenge === w.length && z.von === z.bis ? z.von : null;
}
