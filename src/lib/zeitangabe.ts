import { alsDatum, datumLang, MONATE, tagVon, verschiebe, type Tag } from './datum';

export interface Zeitraum {
  von: Tag;
  bis: Tag;
}
/** Eine erkannte Zeitangabe und die Zahl der Wörter, aus denen sie besteht. */
export interface Zeitfund extends Zeitraum {
  laenge: number;
}

const ZAHLWORT: Record<string, number> = {
  ein: 1, eine: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwoelf: 12, paar: 3,
};
const MONAT: Record<string, number> = {
  januar: 1, jaenner: 1, februar: 2, feber: 2, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};
const WOCHENTAG: Record<string, number> = {
  montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonnabend: 6, sonntag: 0,
};
/** "ersten" bis "einunddreissigsten". */
const ORDNUNG: Record<string, number> = {};
'ersten zweiten dritten vierten fuenften sechsten siebten achten neunten zehnten elften zwoelften dreizehnten vierzehnten fuenfzehnten sechzehnten siebzehnten achtzehnten neunzehnten zwanzigsten'
  .split(' ')
  .forEach((o, i) => (ORDNUNG[o] = i + 1));
'einund zweiund dreiund vierund fuenfund sechsund siebenund achtund neunund'.split(' ').forEach((o, i) => (ORDNUNG[`${o}zwanzigsten`] = 21 + i));
ORDNUNG.dreissigsten = 30;
ORDNUNG.einunddreissigsten = 31;
const tagzahl = (x: string): number | null => (/^\d{1,2}$/.test(x) ? Number(x) : Object.hasOwn(ORDNUNG, x) ? ORDNUNG[x] : null);

const VORWORT = new Set('im in am an vom von den dem der das aus ueber zu waehrend um'.split(' '));

const zwei = (n: number) => String(n).padStart(2, '0');
const jahrVon = (t: Tag) => Number(t.slice(0, 4));

export function gueltigerTag(jahr: number, monat: number, tag: number): Tag | null {
  const t = tagVon(new Date(jahr, monat - 1, tag, 12));
  return t === `${jahr}-${zwei(monat)}-${zwei(tag)}` ? t : null;
}

const monat = (j: number, m: number): Zeitraum => ({ von: tagVon(new Date(j, m - 1, 1, 12)), bis: tagVon(new Date(j, m, 0, 12)) });
const monate = (j: number, m: number, anzahl: number): Zeitraum => ({ von: monat(j, m).von, bis: monat(j, m + anzahl - 1).bis });
const einTag = (t: Tag): Zeitraum => ({ von: t, bis: t });
const wocheVon = (t: Tag): Zeitraum => {
  const montag = verschiebe(t, -((alsDatum(t).getDay() + 6) % 7));
  return { von: montag, bis: verschiebe(montag, 6) };
};

function ostersonntag(j: number): Tag {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${j}-${zwei(Math.floor(n / 31))}-${zwei((n % 31) + 1)}`;
}

/** Zeiten, die jedes Jahr wiederkehren. */
const JAEHRLICH: Record<string, (j: number) => Zeitraum> = {
  fruehling: (j) => monate(j, 3, 3),
  fruehjahr: (j) => monate(j, 3, 3),
  sommer: (j) => monate(j, 6, 3),
  herbst: (j) => monate(j, 9, 3),
  winter: (j) => monate(j, 12, 3),
  weihnachten: (j) => ({ von: `${j}-12-24`, bis: `${j}-12-26` }),
  heiligabend: (j) => einTag(`${j}-12-24`),
  silvester: (j) => einTag(`${j}-12-31`),
  neujahr: (j) => einTag(`${j}-01-01`),
  ostern: (j) => ({ von: verschiebe(ostersonntag(j), -2), bis: verschiebe(ostersonntag(j), 1) }),
  pfingsten: (j) => ({ von: verschiebe(ostersonntag(j), 48), bis: verschiebe(ostersonntag(j), 50) }),
};
for (const [name, m] of Object.entries(MONAT)) JAEHRLICH[name] = (j) => monat(j, m);

type Bezug = 'letzt' | 'dies' | undefined;

/** Ohne Jahr ist der jüngste passende Zeitraum gemeint, der schon begonnen hat. */
function juengster(f: (j: number) => Zeitraum, heute: Tag, bezug: Bezug): Zeitraum {
  const j = jahrVon(heute);
  if (bezug === 'dies') {
    const voriges = f(j - 1);
    return voriges.bis >= heute ? voriges : f(j);
  }
  for (let i = j; ; i--) {
    const z = f(i);
    if (bezug === 'letzt' ? z.bis < heute : z.von <= heute) return z;
  }
}

const jahreszahl = (w?: string): number | null => (w && /^(19|20)\d\d$/.test(w) ? Number(w) : null);
const zahl = (w = ''): number | null => (/^\d{1,3}$/.test(w) ? Number(w) : (ZAHLWORT[w] ?? null));
const mitLaenge = (z: Zeitraum | null, laenge: number): Zeitfund | null => (z ? { ...z, laenge } : null);

function zurueck(heute: Tag, n: number, einheit: string): Tag | null {
  if (/^tage?n?$/.test(einheit)) return verschiebe(heute, -n);
  if (/^wochen?$/.test(einheit)) return verschiebe(heute, -7 * n);
  const m = /^monate?n?$/.test(einheit) ? n : /^jahre?n?$/.test(einheit) ? 12 * n : 0;
  if (!m) return null;
  const d = alsDatum(heute);
  const letzter = new Date(d.getFullYear(), d.getMonth() - m + 1, 0).getDate();
  return tagVon(new Date(d.getFullYear(), d.getMonth() - m, Math.min(d.getDate(), letzter), 12));
}

function kern(w: string[], i: number, heute: Tag): Zeitfund | null {
  const start = i;
  const fertig = (z: Zeitraum | '' | null, ende: number) => mitLaenge(z || null, ende - start);
  const j = jahrVon(heute);

  const einfach: Record<string, number> = { heute: 0, gestern: -1, vorgestern: -2 };
  if (Object.hasOwn(einfach, w[i] ?? '')) return fertig(einTag(verschiebe(heute, einfach[w[i]])), i + 1);

  if (w[i] === 'vor') {
    const n = zahl(w[i + 1]);
    const t = n && w[i + 2] ? zurueck(heute, n, w[i + 2]) : null;
    if (!t) return null;
    const einheit = w[i + 2];
    return fertig(einheit.startsWith('w') ? wocheVon(t) : einheit.startsWith('t') ? einTag(t) : monat(jahrVon(t), Number(t.slice(5, 7))), i + 3);
  }

  let bezug: Bezug;
  if (/^(letzte[rsnm]?|vergangene[rsnm]?|vorige[rsnm]?)$/.test(w[i] ?? '')) bezug = 'letzt';
  else if (/^diese[rsnm]?$/.test(w[i] ?? '')) bezug = 'dies';
  if (bezug) i++;
  const x = w[i];
  if (!x) return null;

  if (bezug === 'letzt') {
    const n = zahl(x);
    const t = n && w[i + 1] ? zurueck(heute, n, w[i + 1]) : null;
    if (t) return fertig({ von: t, bis: heute }, i + 2);
  }
  if (bezug) {
    const vorher = bezug === 'letzt' ? 1 : 0;
    if (x === 'woche') return fertig(wocheVon(verschiebe(heute, -7 * vorher)), i + 1);
    if (x === 'wochenende') {
      const sonntag = wocheVon(heute).bis;
      const ende = verschiebe(sonntag, vorher && sonntag !== heute ? -7 : 0);
      return fertig({ von: verschiebe(ende, -1), bis: ende }, i + 1);
    }
    if (/^monate?s?$/.test(x)) return fertig(monat(j, Number(heute.slice(5, 7)) - vorher), i + 1);
    if (/^jahre?s?$/.test(x)) return fertig({ von: `${j - vorher}-01-01`, bis: `${j - vorher}-12-31` }, i + 1);
  }

  if (Object.hasOwn(WOCHENTAG, x)) {
    let abstand = (alsDatum(heute).getDay() - WOCHENTAG[x] + 7) % 7;
    if (bezug === 'letzt' && abstand === 0) abstand = 7;
    return fertig(einTag(verschiebe(heute, -abstand)), i + 1);
  }

  const punkte = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?$/.exec(x);
  const mitMonat = tagzahl(x) !== null && Object.hasOwn(MONAT, w[i + 1] ?? '');
  if (punkte || mitMonat) {
    const t = punkte ? Number(punkte[1]) : tagzahl(x)!;
    const m = punkte ? Number(punkte[2]) : MONAT[w[i + 1]];
    let ende = i + (punkte ? 1 : 2);
    let jahr = punkte?.[3] ? Number(punkte[3]) + (punkte[3].length === 2 ? 2000 : 0) : null;
    if (!jahr && jahreszahl(w[ende])) jahr = Number(w[ende++]);
    if (jahr) {
      const tag = gueltigerTag(jahr, m, t);
      return fertig(tag && einTag(tag), ende);
    }
    // Ohne Jahr der jüngste solche Tag. Acht Jahre reichen auch für den 29. Februar.
    for (let k = j; k >= j - 8; k--) {
      const tag = gueltigerTag(k, m, t);
      if (tag && tag <= heute) return fertig(einTag(tag), ende);
    }
    return null;
  }

  if (Object.hasOwn(JAEHRLICH, x)) {
    const jahr = jahreszahl(w[i + 1]);
    return jahr ? fertig(JAEHRLICH[x](jahr), i + 2) : fertig(juengster(JAEHRLICH[x], heute, bezug), i + 1);
  }

  const k = x === 'jahr' ? i + 1 : i;
  const jahr = jahreszahl(w[k]);
  return jahr ? fertig({ von: `${jahr}-01-01`, bis: `${jahr}-12-31` }, k + 1) : null;
}

/** Liest ab Wort i eine Zeitangabe. Die Wörter müssen klein geschrieben und umlautfrei sein ("maerz"). */
export function liesZeit(w: string[], i: number, heute: Tag): Zeitfund | null {
  if (w[i] === 'seit') {
    const z = liesZeit(w, i + 1, heute);
    return z && { von: z.von, bis: heute, laenge: z.laenge + 1 };
  }
  if (w[i] === 'von' || w[i] === 'zwischen') {
    const a = liesEinfach(w, i + 1, heute);
    const mitte = a && i + 1 + a.laenge;
    if (mitte && (w[mitte] === 'bis' || w[mitte] === 'und')) {
      const b = liesEinfach(w, mitte + 1, heute);
      if (b) {
        // "von März bis Mai 2024": Das Jahr gilt für beide.
        let von = a.von;
        while (von > b.bis) von = `${jahrVon(von) - 1}${von.slice(4)}`;
        return { von, bis: b.bis, laenge: 2 + a.laenge + b.laenge };
      }
    }
  }
  return liesEinfach(w, i, heute);
}

function liesEinfach(w: string[], i: number, heute: Tag): Zeitfund | null {
  for (let vor = 0; vor <= 2; vor++) {
    const z = kern(w, i + vor, heute);
    if (z) return { ...z, laenge: z.laenge + vor };
    if (!VORWORT.has(w[i + vor])) return null;
  }
  return null;
}

export function zeitraumText({ von, bis }: Zeitraum): string {
  if (von === bis) return datumLang(von);
  const [j, m] = [jahrVon(von), Number(von.slice(5, 7))];
  if (von === `${j}-01-01` && bis === `${j}-12-31`) return String(j);
  if (von === monat(j, m).von && bis === monat(j, m).bis) return `${MONATE[m - 1]} ${j}`;
  return `${datumLang(von)} bis ${datumLang(bis)}`;
}
