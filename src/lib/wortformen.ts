/** Kürzt deutsche Wörter auf ihren Stamm, nach dem Snowball-Verfahren (snowballstem.org). */
export function stamm(wort: string): string {
  const vokal = /[aeiouyäöü]/;
  let w = wort.toLowerCase().replace(/ß/g, 'ss').replace(/(?<=[aeiouyäöü])[uy](?=[aeiouyäöü])/g, (z) => z.toUpperCase());
  const bereich = (ab: number) => {
    for (let i = ab + 1; i < w.length; i++) if (vokal.test(w[i - 1]) && !vokal.test(w[i])) return i + 1;
    return w.length;
  };
  const r1roh = bereich(0);
  const r2 = bereich(r1roh);
  const r1 = Math.max(r1roh, 3);
  const endet = (endung: string, ab: number) => w.endsWith(endung) && w.length - endung.length >= ab;
  const kuerze = (n: number) => (w = w.slice(0, -n));
  const laengste = (endungen: string[]) => endungen.filter((x) => w.endsWith(x)).sort((a, b) => b.length - a.length)[0];

  let x = laengste(['em', 'ern', 'er', 'e', 'en', 'es', 's']);
  if (x && endet(x, r1)) {
    if (x === 's') {
      if (/[bdfghklmnrt]s$/.test(w)) kuerze(1);
    } else {
      kuerze(x.length);
      if (['e', 'en', 'es'].includes(x) && w.endsWith('niss')) kuerze(1);
    }
  }
  x = laengste(['en', 'er', 'est', 'st']);
  if (x && endet(x, r1)) {
    if (x !== 'st') kuerze(x.length);
    else if (/.{3}[bdfghklmnt]st$/.test(w)) kuerze(2);
  }
  x = laengste(['end', 'ung', 'ig', 'ik', 'isch', 'lich', 'heit', 'keit']);
  if (x && endet(x, r2)) {
    if (x === 'end' || x === 'ung') {
      kuerze(3);
      if (endet('ig', r2) && !w.endsWith('eig')) kuerze(2);
    } else if (['ig', 'ik', 'isch'].includes(x)) {
      if (!w.endsWith(`e${x}`)) kuerze(x.length);
    } else {
      kuerze(4);
      if (x === 'keit') {
        if (endet('lich', r2)) kuerze(4);
        else if (endet('ig', r2)) kuerze(2);
      } else if (endet('er', r1) || endet('en', r1)) kuerze(2);
    }
  }
  return w.toLowerCase().replace(/[äöü]/g, (z) => ({ ä: 'a', ö: 'o', ü: 'u' })[z]!);
}

/** Häufige unregelmäßige Verben. Jede Zeile gehört zusammen. */
const UNREGELMAESSIG = `
gehen gehe gehst geht ging gingen gegangen
kommen komme kommst kommt kam kamen gekommen
fahren fahre fährst fährt fuhr fuhren gefahren
essen esse isst aß aßen gegessen
trinken trinke trinkst trinkt trank tranken getrunken
schlafen schlafe schläfst schläft schlief schliefen geschlafen
sehen sehe siehst sieht sah sahen gesehen
lesen lese liest las lasen gelesen
schreiben schreibe schreibst schreibt schrieb schrieben geschrieben
sprechen spreche sprichst spricht sprach sprachen gesprochen
treffen treffe triffst trifft traf trafen getroffen
finden finde findest findet fand fanden gefunden
geben gebe gibst gibt gab gaben gegeben
nehmen nehme nimmst nimmt nahm nahmen genommen
bringen bringe bringst bringt brachte brachten gebracht
denken denke denkst denkt dachte dachten gedacht
bleiben bleibe bleibst bleibt blieb blieben geblieben
laufen laufe läufst läuft lief liefen gelaufen
schwimmen schwimme schwimmst schwimmt schwamm schwammen geschwommen
singen singe singst singt sang sangen gesungen
fliegen fliege fliegst fliegt flog flogen geflogen
helfen helfe hilfst hilft half halfen geholfen
verlieren verliere verlierst verliert verlor verloren
gewinnen gewinne gewinnst gewinnt gewann gewannen gewonnen
beginnen beginne beginnst beginnt begann begannen begonnen
anrufen angerufen rufen rief riefen gerufen
sitzen sitze sitzt saß saßen gesessen
liegen liege liegst liegt lag lagen gelegen
stehen stehe stehst steht stand standen gestanden
tragen trage trägst trägt trug trugen getragen
sterben sterbe stirbst stirbt starb starben gestorben
schneiden schneide schneidet schnitt schnitten geschnitten
streiten streite streitet stritt stritten gestritten
ziehen ziehe ziehst zieht zog zogen gezogen
umziehen umgezogen umzug
wissen weiß weißt wusste wussten gewusst
backen backe backst backt buk gebacken`;

const gruppe = new Map<string, string>();
for (const zeile of UNREGELMAESSIG.trim().split('\n')) {
  const [grundform, ...formen] = zeile.split(' ');
  for (const f of [grundform, ...formen]) gruppe.set(f, `#${grundform}`);
}

/** Alle Stämme eines Wortes, auch für die Schreibweise ae statt ä. */
export function staemme(wort: string): string[] {
  const w = wort.toLowerCase();
  const umlaut = w.replace(/ae|oe|ue/g, (z) => ({ ae: 'ä', oe: 'ö', ue: 'ü' })[z]!);
  const formen = [w, umlaut].flatMap((f) => [stamm(f), gruppe.get(f)]).filter((s): s is string => !!s);
  return [...new Set(formen)];
}

/** Tippfehler-Abstand: fehlende, überzählige, falsche und vertauschte Buchstaben. Über max wird abgebrochen. */
export function abstandHoechstens(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let vorvor: number[] = [];
  let vor = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const jetzt = [i];
    for (let j = 1; j <= b.length; j++) {
      const gleich = a[i - 1] === b[j - 1];
      let n = Math.min(vor[j] + 1, jetzt[j - 1] + 1, vor[j - 1] + (gleich ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, vorvor[j - 2] + 1);
      jetzt.push(n);
    }
    if (Math.min(...jetzt) > max) return false;
    [vorvor, vor] = [vor, jetzt];
  }
  return vor[b.length] <= max;
}
