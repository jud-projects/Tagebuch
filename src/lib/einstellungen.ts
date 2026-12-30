/** Sprachen für Diktat und gesprochene Suche. Die App selbst und die Kommandos bleiben deutsch. */
export const SPRACHEN = { 'de-DE': 'Deutsch', 'en-US': 'Englisch' } as const;
export type Sprache = keyof typeof SPRACHEN;

/** Farbwelten aus styles.css, mit dem Hintergrund für die Statusleiste des Handys. */
export const FARBEN = {
  beere: { name: 'Beere', hell: '#f7f2ec', dunkel: '#211b1e' },
  blau: { name: 'Blau', hell: '#f1f4f9', dunkel: '#191d25' },
  tuerkis: { name: 'Türkis', hell: '#eff6f5', dunkel: '#172020' },
  gruen: { name: 'Grün', hell: '#f4f6ed', dunkel: '#1c2019' },
} as const;
export type Farbe = keyof typeof FARBEN;

export interface Einstellungen {
  sprache: Sprache;
  steuerwoerter: boolean;
  satzzeichen: boolean;
  /** Knopf für Sprachkommandos in der unteren Leiste. */
  kommando: boolean;
  farbe: Farbe;
}

const SCHLUESSEL = 'tagebuch.einstellungen';
const istSprache = (s: unknown): s is Sprache => typeof s === 'string' && Object.hasOwn(SPRACHEN, s);
const istFarbe = (f: unknown): f is Farbe => typeof f === 'string' && Object.hasOwn(FARBEN, f);

/** Gelten nur für dieses Gerät. */
export function ladeEinstellungen(): Einstellungen {
  let g: Partial<Einstellungen> = {};
  try {
    g = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}');
  } catch {
    // beschädigt: Vorgaben verwenden
  }
  return {
    sprache: istSprache(g.sprache) ? g.sprache : 'de-DE',
    steuerwoerter: g.steuerwoerter ?? true,
    satzzeichen: g.satzzeichen ?? true,
    kommando: g.kommando ?? true,
    farbe: istFarbe(g.farbe) ? g.farbe : 'beere',
  };
}

export function speichereEinstellungen(e: Einstellungen): void {
  localStorage.setItem(SCHLUESSEL, JSON.stringify(e));
}

export function zeigeFarbe(farbe: Farbe): void {
  document.documentElement.dataset.farbe = farbe;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = FARBEN[farbe][meta.media.includes('dark') ? 'dunkel' : 'hell'];
  }
}
