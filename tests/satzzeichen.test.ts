import { describe, expect, it } from 'vitest';
import { baueText } from '../src/lib/satzzeichen';

/** Der senkrechte Strich steht für eine Sprechpause. */
const baue = (gesprochen: string, davor = '', regeln = {}) =>
  baueText(davor, gesprochen.split('|').map((roh, i) => ({ roh: roh.trim(), pause: i > 0 })), {
    steuerwoerter: true, automatisch: true, abschliessen: true, ...regeln,
  }).text;

describe('Automatische Satzzeichen', () => {
  it.each([
    ['heute war es schön | wir waren am See', 'Heute war es schön. Wir waren am See.'],
    ['ich ging nach Hause | und kochte uns etwas', 'Ich ging nach Hause und kochte uns etwas.'],
    ['ich blieb zu Hause | weil es regnete', 'Ich blieb zu Hause, weil es regnete.'],
    ['es war kalt draußen | aber die Sonne schien', 'Es war kalt draußen, aber die Sonne schien.'],
    ['dann trafen wir die | Nachbarin aus Graz', 'Dann trafen wir die Nachbarin aus Graz.'],
    ['also | heute war es ruhig', 'Also heute war es ruhig.'],
    ['ich rufe dich an | morgen früh um acht', 'Ich rufe dich an. Morgen früh um acht.'],
    ['ich glaube dass es gut wird obwohl es dauert', 'Ich glaube, dass es gut wird, obwohl es dauert.'],
    ['ich komme auch wenn es regnet', 'Ich komme auch wenn es regnet.'],
    ['es war aber schön', 'Es war aber schön.'],
    ['wann fahren wir in den Urlaub | ich freue mich schon', 'Wann fahren wir in den Urlaub? Ich freue mich schon.'],
    ['warum ist das so schwer', 'Warum ist das so schwer?'],
    ['wie geht es dir heute', 'Wie geht es dir heute?'],
    ['hast du daran gedacht', 'Hast du daran gedacht?'],
    ['wie schön das alles war', 'Wie schön das alles war.'],
    ['was für ein schöner Tag', 'Was für ein schöner Tag.'],
    ['wo wir waren war es warm', 'Wo wir waren war es warm.'],
    ['Milch neue Zeile Brot neue Zeile Käse', 'Milch\nBrot\nKäse'],
  ])('%s', (gesprochen, erwartet) => expect(baue(gesprochen)).toBe(erwartet));

  it('lässt gesprochenen Zeichen den Vorrang', () => {
    expect(baue('das war heute wirklich schön | Fragezeichen | ja sehr sogar Punkt')).toBe('Das war heute wirklich schön? Ja sehr sogar.');
    expect(baue('ich war im Garten Komma | dann im Haus Punkt')).toBe('Ich war im Garten, dann im Haus.');
  });
  it('rührt vorhandenen Text nicht an', () => {
    expect(baue('und dann kam Besuch', 'Ich glaube dass wir hier sind')).toBe('Ich glaube dass wir hier sind und dann kam Besuch.');
  });
  it('lässt sich abschalten', () => {
    expect(baue('ich blieb hier | weil es regnete', '', { automatisch: false })).toBe('Ich blieb hier weil es regnete');
  });
  it('ändert nie ein Wort, nur Zeichen und Großschreibung am Satzanfang', () => {
    const gesprochen = 'wir wissen nicht ob es klappt | wer kommt mit | und dass du es weißt | der Punkt ist klar | als ob das so wäre | falls doch';
    const nur = (s: string) => s.toLowerCase().replace(/[.,?|]/g, '').split(/\s+/).filter(Boolean);
    expect(nur(baue(gesprochen))).toEqual(nur(gesprochen));
  });
});
