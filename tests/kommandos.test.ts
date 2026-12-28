import { describe, expect, it } from 'vitest';
import { BEISPIELE, erkenneKommando, type Kommando } from '../src/lib/kommandos';

const HEUTE = '2026-12-28'; // Montag
const k = (s: string) => erkenneKommando(s, HEUTE);
const tag = (t: string): Kommando => ({ art: 'tag', tag: t });
const suche = (text: string): Kommando => ({ art: 'suche', text });

describe('Kommandoerkennung', () => {
  it.each<[string, Kommando]>([
    ['Neuer Eintrag', { art: 'neu' }],
    ['neuen Eintrag anlegen bitte', { art: 'neu' }],
    ['Eintrag schreiben', { art: 'neu' }],
    ['Ich möchte etwas schreiben', { art: 'neu' }],
    ['Neuer Eintrag für gestern', { art: 'neu', tag: '2026-12-27' }],
    ['Zeig mir heute', tag('2026-12-28')],
    ['Zeig mir gestern.', tag('2026-12-27')],
    ['Zeige mir vorgestern', tag('2026-12-26')],
    ['Geh zu gestern', tag('2026-12-27')],
    ['zurück zu heute', tag('2026-12-28')],
    ['gestern', tag('2026-12-27')],
    ['Was habe ich gestern gemacht?', tag('2026-12-27')],
    ['Was war letzten Montag', tag('2026-12-21')],
    ['Zeig mir den 12. März', tag('2026-03-12')],
    ['Zeig mir den 12. März 2024', tag('2024-03-12')],
    ['Zeig mir den zwölften März', tag('2026-03-12')],
    ['geh zum 12.3.2025', tag('2025-03-12')],
    ['Öffne den 31. Dezember', tag('2025-12-31')],
    ['zeig mir den 24.', tag('2026-12-24')],
    ['zeig mir den Eintrag vom 3. Mai', tag('2026-05-03')],
    ['Was war vor drei Tagen', tag('2026-12-25')],
    ['Zeig mir Heiligabend', tag('2026-12-24')],
    ['zeig mir morgen', tag('2026-12-29')],
    ['Nächster Tag', { art: 'naechster' }],
    ['zum nächsten Tag', { art: 'naechster' }],
    ['einen Tag weiter', { art: 'naechster' }],
    ['Vorheriger Tag', { art: 'vorheriger' }],
    ['ein Tag zurück', { art: 'vorheriger' }],
    ['geh einen Tag zurück', { art: 'vorheriger' }],
    ['Suche nach Urlaub', suche('Urlaub')],
    ['Finde Urlaub', suche('Urlaub')],
    ['Kannst du mal nach Oma Erna suchen', suche('Oma Erna')],
    ['suche nach Kalender', suche('Kalender')],
    ['Suche nach Eintrag löschen', null as never],
    ['Zeig mir Fotos aus Italien', suche('Fotos aus Italien')],
    ['Zeige alle Einträge über Garten', suche('Garten')],
    ['Suche nach Urlaub mit den Kindern', suche('Urlaub mit den Kindern')],
    ['Zeig mir letzte Woche', suche('letzte Woche')],
    ['Öffne den Kalender', { art: 'kalender' }],
    ['Kalender', { art: 'kalender' }],
    ['zeig mir den Kalender', { art: 'kalender' }],
    ['Bild hinzufügen', { art: 'bild', kamera: false }],
    ['füge ein Foto hinzu', { art: 'bild', kamera: false }],
    ['Mach ein Foto', { art: 'bild', kamera: true }],
    ['Foto aufnehmen', { art: 'bild', kamera: true }],
    ['Eintrag löschen', { art: 'loeschen' }],
    ['Lösche den Eintrag', { art: 'loeschen' }],
    ['Lösche bitte diesen Eintrag', { art: 'loeschen' }],
    ['Hilfe', { art: 'hilfe' }],
    ['Was kann ich sagen?', { art: 'hilfe' }],
  ].filter(([, e]) => e) as [string, Kommando][])('%s', (satz, erwartet) => expect(k(satz)).toEqual(erwartet));

  it.each([
    '', 'Banane', 'heute war ein schöner Tag', 'gestern waren wir im Garten', 'Eintrag nicht löschen', 'Bild löschen',
    'ich habe den Eintrag von gestern gelöscht', 'lösche alles', 'das nächste Mal', 'ein neues Auto', 'suche nach', 'zeig mir den 30. Februar 2025',
    'zeig mir den 45.', 'der Kalender hängt an der Wand', 'neuer Eintrag Banane',
  ])('rät nicht: "%s"', (satz) => expect(k(satz)).toBeNull());

  it('löscht nie wegen einer Suche', () => expect(k('Suche nach Eintrag löschen')?.art).not.toBe('loeschen'));
  it('versteht jedes Beispiel aus der eigenen Hilfe', () => {
    for (const [satz, dazu] of BEISPIELE) {
      expect(k(satz), satz).not.toBeNull();
      for (const [, zitat] of dazu.matchAll(/„([^“]+)“/g)) {
        expect(k(zitat) ?? k(`Zeig mir ${zitat}`) ?? k(`Suche nach ${zitat}`), zitat).not.toBeNull();
      }
    }
  });
});
