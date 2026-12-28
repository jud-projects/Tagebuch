import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { liesKameradaten } from '../src/lib/kameradaten';
import { naechsterOrt } from '../src/lib/orte';
import { aufnahmeort, aufnahmezeit } from '../src/lib/unterschrift';
import { mitKameradaten } from './hilfen/kameradaten';

const LEER = Buffer.from('ffd8ffdb0004000000000000000000000000ffd9', 'hex');
const lies = (b: Buffer) => liesKameradaten(new Uint8Array(b).buffer);
const bild = { id: '1', breite: 1, hoehe: 1 };

describe('Kameradaten', () => {
  it.each([true, false])('liest Zeit und Ort (Bytefolge klein: %s)', (klein) => {
    const b = mitKameradaten(LEER, { klein, ausrichtung: 1, zeit: '2025:03:12 14:32:10', lat: [33, 51, 30, 'S'], lon: [70, 30, 0, 'W'] });
    expect(lies(b)).toEqual({ aufgenommen: '2025-03-12T14:32', position: { lat: -33.85833, lon: -70.5 } });
  });
  it('übergeht fehlende, unsinnige und abgeschnittene Angaben', () => {
    expect(lies(LEER)).toEqual({});
    expect(lies(Buffer.from('kein Bild'))).toEqual({});
    expect(lies(Buffer.alloc(0))).toEqual({});
    expect(lies(mitKameradaten(LEER, { zeit: '0000:00:00 00:00:00' }))).toEqual({});
    expect(lies(mitKameradaten(LEER, { zeit: '2025:02:31 10:00:00' }))).toEqual({});
    expect(lies(mitKameradaten(LEER, { zeit: '2025:03:12 14:32:10', lat: [0, 0, 0, 'N'], lon: [0, 0, 0, 'E'] }))).toEqual({ aufgenommen: '2025-03-12T14:32' });
    const ganz = mitKameradaten(LEER, { zeit: '2025:03:12 14:32:10', lat: [47, 0, 0, 'N'], lon: [13, 0, 0, 'E'] });
    for (let n = 0; n < ganz.length; n++) expect(() => lies(ganz.subarray(0, n))).not.toThrow();
  });
});

describe('Ortsname', () => {
  const daten = readFileSync('public/orte.txt', 'utf8');
  it.each([
    ['Stephansplatz', 48.2085, 16.3731, 'Wien'],
    ['Marienplatz', 48.1374, 11.5755, 'München'],
    ['Kölner Dom', 50.9413, 6.9583, 'Köln'],
    ['Zürich HB', 47.3779, 8.5403, 'Zürich'],
    ['Kolosseum', 41.8902, 12.4922, 'Rom, Italien'],
    ['Meran', 46.6696, 11.1594, 'Meran, Italien'],
  ])('%s', (_, lat, lon, erwartet) => expect(naechsterOrt(daten, { lat, lon })).toBe(erwartet));
  it('nennt mitten im Meer keinen Ort', () => expect(naechsterOrt(daten, { lat: 30, lon: -40 })).toBeUndefined());
  it('rechnet über die Datumsgrenze', () => {
    expect(naechsterOrt('Test\tFJ\t-17000\t179990\t10', { lat: -17, lon: -179.99 })).toBe('Test, Fidschi');
  });
});

describe('Bildunterschrift', () => {
  it('zeigt Ort oder Koordinaten und lässt einen geleerten Ort leer', () => {
    const position = { lat: -30.5, lon: 40.12345 };
    expect(aufnahmeort({ ...bild, position })).toBe('30,500° S, 40,123° O');
    expect(aufnahmeort({ ...bild, position, ort: '' })).toBe('');
    expect(aufnahmezeit({ ...bild, aufgenommen: '2025-03-12T14:32' })).toBe('12. März 2025, 14:32 Uhr');
    expect(aufnahmezeit(bild)).toBe('');
  });
});
