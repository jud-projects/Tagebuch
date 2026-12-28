import type { Eintrag } from '../daten/typen';
import type { Tag } from './datum';
import { abstandHoechstens, staemme } from './wortformen';
import { liesZeit, zeitraumText, type Zeitraum } from './zeitangabe';

const ERSATZ: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** Kleinschreibung, ä = ae, ß = ss, ohne Akzente. */
export const normiere = (s: string): string =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöüß]/g, (z) => ERSATZ[z])
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

export const begriffe = (anfrage: string): string[] => [
  ...new Set(
    normiere(anfrage)
      .split(/\s+/)
      .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter(Boolean),
  ),
];

interface Zeile {
  eintrag: Eintrag;
  norm: string;
}

export interface Suchindex {
  zeilen: Zeile[];
  /** Jedes vorkommende Wort mit den Nummern seiner Einträge. */
  woerter: Map<string, number[]>;
  /** Erst bei der ersten Suche berechnet. */
  staemme?: Map<string, string[]>;
}

const ortsnamen = (e: Eintrag): string[] => (e.bilder ?? []).map((b) => b.ort ?? '').filter(Boolean);

/** Einmal vorbereitet, geht jede weitere Suche beim Tippen schnell. Neueste Einträge zuerst. */
export function baueIndex(eintraege: Eintrag[]): Suchindex {
  const woerter = new Map<string, number[]>();
  const zeilen = [...eintraege]
    .sort((a, b) => b.tag.localeCompare(a.tag) || b.uhrzeit.localeCompare(a.uhrzeit) || b.erstellt.localeCompare(a.erstellt))
    .map((eintrag, nr) => {
      const text = [eintrag.text, ...ortsnamen(eintrag)].join('\n');
      for (const w of new Set(text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u))) {
        if (!w) continue;
        const liste = woerter.get(w);
        if (liste) liste.push(nr);
        else woerter.set(w, [nr]);
      }
      return { eintrag, norm: normiere(text) };
    });
  return { zeilen, woerter };
}

/** Wörter ohne eigene Aussage. Sie stören nur beim Verstehen, wörtlich gesucht wird trotzdem auch mit ihnen. */
const FUELLWOERTER = new Set(
  `der die das den dem des ein eine einen einem einer eines im in am an vom von zu zum zur aus mit bei beim auf fuer und oder um ueber
   ich wir mir mich uns du er sie es man mein meine meinen meinem meiner unser unsere unseren
   zeig zeige such suche suchen finde find finden nach bitte alle alles eintrag eintraege eintraegen tagebuch gib gibt
   wo was wann wer wie habe hab haben hatte hatten war waren bin sind ist als wieder mal denen dass`.split(/\s+/),
);
const FOTO = /^(fotos?|photos?|bild|bilder|bildern|aufnahmen?)$/;

export interface Verstanden {
  begriffe: string[];
  fotos?: boolean;
  zeit?: Zeitraum;
}

/** Trennt "Fotos vom Haus letzten Sommer" in Fotofilter, Zeitraum und das eigentliche Suchwort. */
export function verstehe(anfrage: string, heute: Tag): Verstanden {
  const w = normiere(anfrage)
    .split(/\s+/)
    .map((x) => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  const v: Verstanden = { begriffe: [] };
  for (let i = 0; i < w.length; ) {
    const zeit = v.zeit ? null : liesZeit(w, i, heute);
    if (zeit) {
      v.zeit = { von: zeit.von, bis: zeit.bis };
      i += zeit.laenge;
    } else if (w[i] === 'ohne' && FOTO.test(w[i + 1] ?? '')) {
      v.fotos = false;
      i += 2;
    } else if (FOTO.test(w[i])) {
      v.fotos = true;
      i++;
    } else {
      if (!FUELLWOERTER.has(w[i]) && !v.begriffe.includes(w[i])) v.begriffe.push(w[i]);
      i++;
    }
  }
  return v;
}

export interface Fund {
  eintrag: Eintrag;
  /** Was im Text hervorgehoben wird. */
  marken: string[];
}

export interface Suchergebnis {
  genau: Fund[];
  aehnlich: Fund[];
  /** Kurze Beschreibung, wenn mehr als bloße Wörter verstanden wurde. */
  hinweis: string;
  fotos: boolean;
}

/** Andere Formen eines Wortes ("Häuser" zu "Haus"), auch am Ende zusammengesetzter Wörter ("Hochhäuser"). */
function verwandte(index: Suchindex, begriff: string): string[] {
  if (begriff.length < 3) return [];
  index.staemme ??= new Map([...index.woerter.keys()].map((w) => [w, staemme(w)]));
  const gesucht = staemme(begriff);
  const treffer: string[] = [];
  for (const [wort, formen] of index.staemme) {
    const passt = formen.some((f) =>
      gesucht.some((g) => {
        if (f === g) return true;
        const rest = f.length - g.length;
        // Der hintere Wortteil muss etwa so lang sein wie das Gesuchte, sonst fände "Garten" auch "Stuttgart".
        return g[0] !== '#' && g.length >= 4 && rest >= 3 && f.endsWith(g) && wort.length - rest >= begriff.length - 1;
      }),
    );
    if (passt) treffer.push(wort);
  }
  return treffer;
}

function vertippte(index: Suchindex, begriff: string): string[] {
  if (begriff.length < 5) return [];
  const max = begriff.length >= 9 ? 2 : 1;
  return [...index.woerter.keys()].filter((w) => !/\d/.test(w) && abstandHoechstens(begriff, normiere(w), max));
}

export function suche(index: Suchindex, anfrage: string, heute: Tag): Suchergebnis {
  const woertlich = begriffe(anfrage);
  const v = verstehe(anfrage, heute);
  const mitFilter = v.fotos !== undefined || !!v.zeit;
  const ergebnis: Suchergebnis = { genau: [], aehnlich: [], hinweis: '', fotos: v.fotos === true };
  if (!woertlich.length) return ergebnis;

  if (mitFilter) {
    ergebnis.hinweis = [
      v.fotos === true ? 'Einträge mit Fotos' : v.fotos === false ? 'Einträge ohne Fotos' : '',
      ...v.begriffe.map((b) => `„${originalwort(anfrage, b)}“`),
      v.zeit ? zeitraumText(v.zeit) : '',
    ].filter(Boolean).join(' · ');
  }

  // Zu jedem Begriff: welche Einträge ihn in anderer Form enthalten, und in welcher.
  const andere = v.begriffe.map((b) => {
    let formen = verwandte(index, b);
    if (!formen.length && !index.zeilen.some((z) => z.norm.includes(b))) formen = vertippte(index, b);
    const je = new Map<number, string[]>();
    for (const f of formen) {
      for (const nr of index.woerter.get(f)!) je.set(nr, [...(je.get(nr) ?? []), normiere(f)]);
    }
    return je;
  });

  index.zeilen.forEach(({ eintrag, norm }, nr) => {
    const fotos = !!eintrag.bilder?.length;
    const imFilter =
      (v.fotos === undefined || v.fotos === fotos) && (!v.zeit || (eintrag.tag >= v.zeit.von && eintrag.tag <= v.zeit.bis));
    const verstanden = imFilter && (mitFilter || v.begriffe.length > 0);
    if (verstanden && v.begriffe.every((b) => norm.includes(b))) {
      ergebnis.genau.push({ eintrag, marken: v.begriffe });
    } else if (woertlich.every((b) => norm.includes(b))) {
      // Die Eingabe wörtlich genommen: So geht nie ein Treffer verloren, weil etwas falsch verstanden wurde.
      ergebnis.genau.push({ eintrag, marken: woertlich });
    } else if (verstanden && v.begriffe.every((b, i) => norm.includes(b) || andere[i].has(nr))) {
      ergebnis.aehnlich.push({ eintrag, marken: v.begriffe.flatMap((b, i) => [b, ...(andere[i].get(nr) ?? [])]) });
    }
  });
  return ergebnis;
}

const originalwort = (anfrage: string, begriff: string): string =>
  anfrage.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).find((w) => normiere(w) === begriff) ?? begriff;

export interface Teil {
  text: string;
  treffer: boolean;
}

/** Zerlegt Text in getroffene und übrige Teile. Die Stellen beziehen sich auf den Originaltext. */
export function markiere(original: string, alle: string[]): Teil[] {
  const text = original.normalize('NFC');
  let norm = '';
  const stelle: number[] = []; // Position im Text zu jedem Zeichen von norm
  let p = 0;
  for (const zeichen of text) {
    const n = normiere(zeichen);
    for (let i = 0; i < n.length; i++) stelle.push(p);
    norm += n;
    p += zeichen.length;
  }
  stelle.push(p);

  const getroffen = new Uint8Array(text.length);
  for (const b of alle) {
    for (let i = norm.indexOf(b); i >= 0; i = norm.indexOf(b, i + 1)) {
      const letztes = stelle[i + b.length - 1];
      getroffen.fill(1, stelle[i], letztes + String.fromCodePoint(text.codePointAt(letztes)!).length);
    }
  }
  const teile: Teil[] = [];
  for (let i = 0, von = 0; i < text.length; i++) {
    if (i + 1 < text.length && getroffen[i + 1] === getroffen[von]) continue;
    teile.push({ text: text.slice(von, i + 1), treffer: !!getroffen[von] });
    von = i + 1;
  }
  return teile;
}

const DAVOR = 50;
const LAENGE = 170;

/** Kurzer Ausschnitt rund um den ersten Treffer. Steht er nur in einem Bildort, wird dieser gezeigt. */
export function ausschnitt(e: Eintrag, alle: string[]): Teil[] {
  const trifft = (s: string) => alle.some((b) => normiere(s).includes(b));
  if (!trifft(e.text)) {
    const ort = ortsnamen(e).find(trifft);
    if (ort) return [{ text: 'Foto: ', treffer: false }, ...markiere(ort, alle)];
  }
  if (!e.text.trim()) return [{ text: ortsnamen(e)[0] ? `Foto: ${ortsnamen(e)[0]}` : 'Foto ohne Text', treffer: false }];
  const text = e.text.normalize('NFC').replace(/\s/g, ' ');
  const teile = markiere(text, alle);
  let erster = 0;
  for (const t of teile) {
    if (t.treffer) break;
    erster += t.text.length;
  }
  if (erster >= text.length) erster = 0;
  const treffende = erster + (teile.find((t) => t.treffer)?.text.length ?? 0);

  let von = Math.max(0, erster - DAVOR);
  if (von > 0) {
    const luecke = text.indexOf(' ', von);
    von = luecke >= 0 && luecke < erster ? luecke + 1 : erster;
  }
  let bis = Math.min(text.length, Math.max(von + LAENGE, treffende));
  if (bis < text.length) {
    const luecke = text.lastIndexOf(' ', bis);
    if (luecke >= treffende) bis = luecke;
  }
  const ergebnis = markiere(text.slice(von, bis), alle);
  if (von > 0) ergebnis.unshift({ text: '… ', treffer: false });
  if (bis < text.length) ergebnis.push({ text: ' …', treffer: false });
  return ergebnis;
}
