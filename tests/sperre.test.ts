import { beforeEach, describe, expect, it } from 'vitest';
import { neuerCode, Sperre } from '../src/sperre/sperre';

class Ablage implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}
const MIN = 60_000;
let ablage: Ablage;
let uhr: number;
const oeffne = () => new Sperre(ablage, 10, () => uhr);
const CODE = 'ABCD-EFGH-2345';
let s: Sperre;
beforeEach(async () => {
  ablage = new Ablage();
  uhr = 1_000_000_000;
  s = oeffne();
  await s.richteEin('4711', CODE);
});

describe('App-Sperre', () => {
  it('ist ohne Einrichtung aus und danach bei jedem Start zu', () => {
    expect(new Sperre(new Ablage()).gesperrt).toBe(false);
    expect(s.gesperrt).toBe(false);
    expect(oeffne().gesperrt).toBe(true);
  });

  it('speichert weder PIN noch Code lesbar und salzt jedes Mal neu', async () => {
    const roh = [...ablage.m.values()].join();
    expect(roh).not.toContain('4711');
    expect(roh).not.toContain('ABCD');
    const vorher = JSON.parse(roh).pin;
    await s.richteEin('4711', CODE);
    expect(JSON.parse([...ablage.m.values()].join()).pin).not.toBe(vorher);
  });

  it('prüft PIN und Code, den Code auch klein und ohne Striche', async () => {
    expect(await s.pruefe('4712')).toBe('falsch');
    expect(await s.pruefe('4711')).toBe('richtig');
    expect(await s.pruefeCode('abcd efgh2345')).toBe(true);
    expect(await s.pruefeCode('ABCD-EFGH-2346')).toBe(false);
  });

  it('lässt nach drei Fehlversuchen immer länger warten, auch nach Neustart', async () => {
    const zeiten: number[] = [];
    for (let i = 0; i < 9; i++) {
      expect(await s.pruefe('0000')).toBe('falsch');
      zeiten.push(s.wartezeit / 1000);
      uhr += s.wartezeit;
    }
    expect(zeiten).toEqual([0, 0, 30, 60, 300, 900, 3600, 3600, 3600]);
    await s.pruefe('0000');
    const neu = oeffne();
    expect(await neu.pruefe('4711')).toBe('warten');
    uhr += 60 * MIN;
    expect(await neu.pruefe('4711')).toBe('richtig');
    expect(await neu.pruefe('0000')).toBe('falsch');
    expect(neu.wartezeit).toBe(0);
  });

  it('sperrt nach der eingestellten Zeit im Hintergrund', () => {
    for (const [nach, weg, zu] of [[0, 1, true], [1, MIN - 1, false], [1, MIN, true], [5, 4 * MIN, false], [15, 15 * MIN, true]] as const) {
      s.setzeNach(nach);
      s.verlasse();
      expect(s.gesperrt).toBe(nach === 0);
      uhr += weg;
      s.kehreZurueck();
      expect(s.gesperrt, `${nach} min, ${weg} ms`).toBe(zu);
      s.entsperre();
    }
  });

  it('bleibt bei Galerie oder Google-Fenster kurz offen, aber nicht lange', () => {
    s.setzeNach(0);
    s.erwarteEigenesFenster();
    uhr += 300;
    s.verlasse();
    uhr += MIN;
    s.kehreZurueck();
    expect(s.gesperrt).toBe(false);
    // Gilt nur einmal.
    s.verlasse();
    expect(s.gesperrt).toBe(true);
    s.entsperre();
    s.erwarteEigenesFenster();
    s.verlasse();
    uhr += 3 * MIN;
    s.kehreZurueck();
    expect(s.gesperrt).toBe(true);
  });

  it('sperrt auch, wenn die Uhr zurückgestellt wurde', () => {
    s.verlasse();
    uhr -= 1000;
    s.kehreZurueck();
    expect(s.gesperrt).toBe(true);
  });

  it('hebt ohne Code erst nach der Frist auf und meldet den Versuch', () => {
    s.sperre();
    s.frageRuecksetzenAn(24 * 60 * MIN);
    s.frageRuecksetzenAn(60 * MIN);
    s.frageRuecksetzenAn(24 * 60 * MIN);
    expect(oeffne().ruecksetzfrist).toBe(60 * MIN);
    uhr += 60 * MIN;
    expect(s.ruecksetzfrist).toBe(0);
    s.entsperre();
    expect(s.ruecksetzfrist).toBeNull();
    expect(s.versuchBemerkt).toBe(true);
    s.schalteAus();
    expect(oeffne().gesperrt).toBe(false);
  });

  it('übernimmt Änderungen aus einem anderen Fenster', async () => {
    const zweites = oeffne();
    s.schalteAus();
    zweites.gleicheAn('tagebuch.sperre');
    expect([zweites.an, zweites.gesperrt]).toEqual([false, false]);
  });

  it('erzeugt gut lesbare, verschiedene Codes', () => {
    const codes = Array.from({ length: 200 }, neuerCode);
    expect(new Set(codes).size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  });
});
