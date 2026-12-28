import { describe, expect, it } from 'vitest';
import { monatsraster, relativ, tagVon, verschiebe, wochentag, datumLang } from '../src/lib/datum';

describe('Datum', () => {
  it('blättert über Monats-, Jahres- und Schaltjahrgrenzen', () => {
    expect(verschiebe('2026-12-31', 1)).toBe('2027-01-01');
    expect(verschiebe('2028-03-01', -1)).toBe('2028-02-29');
    expect(verschiebe('2026-03-28', 1)).toBe('2026-03-29');
    expect(verschiebe('2026-03-29', 1)).toBe('2026-03-30');
  });
  it('nutzt die Ortszeit, auch kurz nach Mitternacht', () => {
    expect(tagVon(new Date(2026, 5, 1, 0, 5))).toBe('2026-06-01');
  });
  it('benennt nahe Tage', () => {
    expect(relativ('2026-12-28', '2026-12-28')).toBe('Heute');
    expect(relativ('2026-12-26', '2026-12-28')).toBe('Vorgestern');
    expect(relativ('2026-12-01', '2026-12-28')).toBeNull();
  });
  it('schreibt Datumsangaben auf Deutsch', () => {
    expect(wochentag('2026-12-28')).toBe('Montag');
    expect(datumLang('2026-03-12')).toBe('12. März 2026');
  });
  it('beginnt Kalenderwochen am Montag', () => {
    const r = monatsraster(2026, 12);
    expect(r[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(r.flat().filter(Boolean)).toHaveLength(31);
    expect(r.every((w) => w.length === 7)).toBe(true);
  });
});
