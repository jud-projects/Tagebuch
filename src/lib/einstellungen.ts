export const SPRACHEN = { 'de-DE': 'Deutschland', 'de-AT': 'Österreich', 'de-CH': 'Schweiz' } as const;
export type Sprache = keyof typeof SPRACHEN;

export interface Einstellungen {
  sprache: Sprache;
  steuerwoerter: boolean;
  satzzeichen: boolean;
  /** Knopf für Sprachkommandos in der unteren Leiste. */
  kommando: boolean;
}

const SCHLUESSEL = 'tagebuch.einstellungen';
const istSprache = (s: unknown): s is Sprache => typeof s === 'string' && Object.hasOwn(SPRACHEN, s);

/** Gelten nur für dieses Gerät. */
export function ladeEinstellungen(): Einstellungen {
  let g: Partial<Einstellungen> = {};
  try {
    g = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}');
  } catch {
    // beschädigt: Vorgaben verwenden
  }
  return {
    sprache: istSprache(g.sprache) ? g.sprache : istSprache(navigator.language) ? navigator.language : 'de-DE',
    steuerwoerter: g.steuerwoerter ?? true,
    satzzeichen: g.satzzeichen ?? true,
    kommando: g.kommando ?? true,
  };
}

export function speichereEinstellungen(e: Einstellungen): void {
  localStorage.setItem(SCHLUESSEL, JSON.stringify(e));
}
