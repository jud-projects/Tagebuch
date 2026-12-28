import { expect, it } from 'vitest';
import { neuerEintrag } from '../src/daten/typen';
import { alsBuch, erweitere, fensterUm, naechsterTag } from '../src/lib/lesefenster';

const e = (tag: string, text: string, uhrzeit = '10:00') => ({ ...neuerEintrag(tag), text, uhrzeit });

it('ordnet Tage und Einträge aufsteigend und lässt Leeres und Gelöschtes weg', () => {
  const buch = alsBuch([e('2026-05-02', 'b', '20:00'), e('2025-01-01', 'x'), e('2026-05-02', 'a', '08:00'), e('2026-06-01', ' '), { ...e('2026-07-01', 'weg'), geloescht: true }]);
  expect(buch.map(([t, l]) => [t, l.map((x) => x.text)])).toEqual([['2025-01-01', ['x']], ['2026-05-02', ['a', 'b']]]);
  expect([naechsterTag(buch, '2024-01-01'), naechsterTag(buch, '2025-06-01'), naechsterTag(buch, '2027-01-01'), naechsterTag([], '2027-01-01')]).toEqual([0, 1, 1, -1]);
});

it('erreicht in beide Richtungen jeden Tag und bleibt begrenzt', () => {
  let f = fensterUm(500, 1000);
  for (let i = 0; i < 200 && f.von > 0; i++) f = erweitere(f, 'frueher', 1000);
  expect(f).toEqual({ von: 0, bis: 80 });
  for (let i = 0; i < 200 && f.bis < 1000; i++) {
    const neu = erweitere(f, 'spaeter', 1000);
    expect(neu.von).toBeLessThan(f.bis);
    f = neu;
  }
  expect(f).toEqual({ von: 920, bis: 1000 });
});
