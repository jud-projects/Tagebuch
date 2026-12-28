import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosave } from '../src/daten/autosave';
import { Datenbank } from '../src/daten/datenbank';
import { geaendert, naechsterZeitpunkt, neuerEintrag } from '../src/daten/typen';

class Ablage implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

let db: Datenbank;
let ablage: Ablage;
let auto: Autosave;
let nr = 0;
const TAG = '2026-12-28';
const mitText = (text: string) => geaendert(neuerEintrag(TAG), { text });

beforeEach(async () => {
  db = await Datenbank.oeffne(`test-${nr++}`);
  ablage = new Ablage();
  auto = new Autosave(db, ablage);
});
afterEach(() => {
  vi.restoreAllMocks();
  db.schliesse();
});

describe('Datenbank', () => {
  it('ersetzt Neueres nie durch Älteres', async () => {
    const alt = mitText('alt');
    const neu = geaendert(alt, { text: 'neu' });
    await db.speichere(neu);
    expect(await db.speichere(alt)).toBe(false);
    expect((await db.hole(alt.id))?.text).toBe('neu');
  });
  it('behält eine Löschmarkierung ohne Text und lässt Altes nicht zurückkehren', async () => {
    const e = mitText('geheim');
    await db.speichere(e);
    await db.loesche(e);
    expect(await db.eintraegeAm(TAG)).toEqual([]);
    expect(await db.hole(e.id)).toMatchObject({ geloescht: true, text: '' });
    expect(await db.speichere(e)).toBe(false);
  });
  it('sortiert nach Uhrzeit und markiert nur Tage mit Inhalt', async () => {
    const a = { ...mitText('spät'), uhrzeit: '20:00' };
    const b = { ...mitText('früh'), uhrzeit: '07:00' };
    const leer = { ...neuerEintrag('2026-12-05') };
    const andererMonat = { ...mitText('x'), tag: '2026-11-30' };
    for (const e of [a, b, leer, andererMonat]) await db.speichere(e);
    expect((await db.eintraegeAm(TAG)).map((e) => e.text)).toEqual(['früh', 'spät']);
    expect([...(await db.tageMitEintraegen('2026-12'))]).toEqual([TAG]);
  });
  it('zählt Zeitpunkte auch bei zurückgestellter Uhr weiter', () => {
    expect(naechsterZeitpunkt('2030-01-01T00:00:00.000Z', 0)).toBe('2030-01-01T00:00:00.001Z');
  });
});

describe('Automatisches Speichern', () => {
  it('sichert den letzten Stand und räumt den Entwurf auf', async () => {
    const e = mitText('Hallo');
    auto.aendere(e);
    expect(auto.status).toBe('speichert');
    expect(ablage.length).toBe(1);
    auto.aendere(geaendert(e, { text: 'Hallo Welt' }));
    expect(await auto.sichere()).toBe(true);
    expect((await db.hole(e.id))?.text).toBe('Hallo Welt');
    expect(ablage.length).toBe(0);
    expect(auto.status).toBe('gespeichert');
  });
  it('verliert nichts, wenn während des Speicherns weitergeschrieben wird', async () => {
    const e = mitText('eins');
    auto.aendere(e);
    const lauf = auto.sichere();
    auto.aendere(geaendert(e, { text: 'eins zwei' }));
    await lauf;
    await auto.sichere();
    expect((await db.hole(e.id))?.text).toBe('eins zwei');
  });
  it('stellt Text nach abruptem Schließen wieder her', async () => {
    const e = mitText('fast verloren');
    auto.aendere(e);
    const nachNeustart = new Autosave(db, ablage);
    expect(await nachNeustart.stelleEntwuerfeWiederHer()).toBe(1);
    expect((await db.eintraegeAm(TAG))[0].text).toBe('fast verloren');
    expect(ablage.length).toBe(0);
  });
  it('hebt den Text bei einem Speicherfehler auf und versucht es erneut', async () => {
    const e = mitText('wichtig');
    vi.spyOn(db, 'speichere').mockRejectedValueOnce(new Error('voll'));
    auto.aendere(e);
    expect(await auto.sichere()).toBe(false);
    expect(auto.status).toBe('fehler');
    expect(ablage.length).toBe(1);
    expect(await auto.sichere()).toBe(true);
    expect((await db.hole(e.id))?.text).toBe('wichtig');
  });
  it('legt keine leeren neuen Einträge an, speichert aber geleerte vorhandene', async () => {
    const leer = neuerEintrag(TAG);
    auto.aendere(leer);
    await auto.sichere();
    expect(await db.hole(leer.id)).toBeUndefined();

    const e = mitText('Text');
    auto.aendere(e);
    await auto.sichere();
    auto.aendere(geaendert(e, { text: '' }));
    await auto.sichere();
    expect((await db.hole(e.id))?.text).toBe('');
  });
  it('lässt gelöschte Einträge nicht durch einen offenen Entwurf zurückkehren', async () => {
    const e = mitText('weg damit');
    auto.aendere(e);
    await auto.loesche(e);
    await auto.sichere();
    await new Autosave(db, ablage).stelleEntwuerfeWiederHer();
    expect(await db.eintraegeAm(TAG)).toEqual([]);
  });
});
