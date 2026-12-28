import type { Position } from './kameradaten';

/** Weiter weg vom Ortsrand (in km) wird kein Name mehr genannt. */
const MAX_ABSTAND = 25;
const KM_JE_GRAD = 111.2;
const DEUTSCHSPRACHIG = ['DE', 'AT', 'CH'];

let liste: Promise<string> | undefined;

/** Sucht den Ortsnamen auf dem Gerät. Es wird kein Dienst im Internet nach der Position gefragt. */
export async function ortsname(p: Position): Promise<string | undefined> {
  liste ??= fetch(`${import.meta.env.BASE_URL}orte.txt`).then((a) => {
    if (!a.ok) throw new Error('Ortsliste fehlt');
    return a.text();
  });
  try {
    return naechsterOrt(await liste, p);
  } catch {
    liste = undefined;
    return undefined;
  }
}

/** Nächster Ort, gemessen ab dem ungefähren Ortsrand, damit große Städte nicht ihren Vororten unterliegen. */
export function naechsterOrt(daten: string, p: Position): string | undefined {
  const kmJeLaengengrad = KM_JE_GRAD * Math.cos((p.lat * Math.PI) / 180);
  let bester: string[] | undefined;
  let bestesMass = MAX_ABSTAND;
  for (const zeile of daten.split('\n')) {
    const f = zeile.split('\t');
    if (f.length < 5) continue;
    const dy = (Number(f[2]) / 1000 - p.lat) * KM_JE_GRAD;
    if (Math.abs(dy) > 80) continue;
    let dl = Math.abs(Number(f[3]) / 1000 - p.lon);
    if (dl > 180) dl = 360 - dl;
    const mass = Math.hypot(dy, dl * kmJeLaengengrad) - Number(f[4]) / 10;
    if (mass < bestesMass) {
      bestesMass = mass;
      bester = f;
    }
  }
  if (!bester) return undefined;
  const [name, land] = bester;
  if (DEUTSCHSPRACHIG.includes(land)) return name;
  return `${name}, ${new Intl.DisplayNames('de', { type: 'region' }).of(land)}`;
}
