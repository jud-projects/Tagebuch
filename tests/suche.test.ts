import { describe, expect, it, vi } from 'vitest';
import type { Erkenner } from '../src/lib/diktat';
import { neuerEintrag, type Eintrag } from '../src/daten/typen';
import { ausschnitt, baueIndex, LEERE_SUCHE, markiere, suche, zeitraumVon } from '../src/lib/suche';
import { hoereEinmal } from '../src/lib/zuhoeren';

const e = (tag: string, text: string, mehr: Partial<Eintrag> = {}): Eintrag => ({ ...neuerEintrag(tag), text, ...mehr });
const alle = [
  e('2025-07-02', 'Die Straße nach Müllheim war gesperrt.'),
  e('2026-01-10', 'STRASSE geräumt, viel Schnee'),
  e('2026-08-03', 'Urlaub am See', { bilder: [{ id: '1', breite: 1, hoehe: 1, ort: 'Zürich' }] }),
  e('2026-12-28', 'Im Café mit Oma.\nDanach Spaziergang'),
];
const finde = (q: string, z = {}) => suche(baueIndex(alle), q, z).map((x) => x.tag);
const fett = (q: string, x: Eintrag) => ausschnitt(x, q).filter((t) => t.treffer).map((t) => t.text);

describe('Suche', () => {
  it.each(['straße', 'STRASSE', 'Strasse', 'straß'])('findet beide Schreibweisen: %s', (q) => expect(finde(q)).toEqual(['2026-01-10', '2025-07-02']));
  it.each(['müllheim', 'Muellheim', 'MU\u0308LLHEIM'])('Umlaute: %s', (q) => expect(finde(q)).toEqual(['2025-07-02']));
  it('ignoriert Akzente und Satzzeichen, verlangt alle Wörter in beliebiger Reihenfolge', () => {
    expect(finde('cafe')).toEqual(['2026-12-28']);
    expect(finde('Spaziergang, Oma!')).toEqual(['2026-12-28']);
    expect(finde('Oma Schnee')).toEqual([]);
    expect(finde('  ... ')).toEqual([]);
  });
  it('findet Aufnahmeorte von Bildern', () => {
    expect(finde('zuerich')).toEqual(['2026-08-03']);
    expect(ausschnitt(alle[2], 'zuerich')).toEqual([{ text: 'Foto: ', treffer: false }, { text: 'Zürich', treffer: true }]);
  });
  it('filtert nach Zeitraum, auch bei vertauschten Grenzen', () => {
    expect(finde('straße', { von: '2026-01-01' })).toEqual(['2026-01-10']);
    expect(finde('straße', { von: '2025-12-31', bis: '2025-01-01' })).toEqual(['2025-07-02']);
    expect(finde('straße', { von: '2026-01-10', bis: '2026-01-10' })).toEqual(['2026-01-10']);
    expect(zeitraumVon({ ...LEERE_SUCHE, art: 'vorjahr' }, '2026-12-28')).toEqual({ von: '2025-01-01', bis: '2025-12-31' });
  });
  it('markiert genau die Stelle im Originaltext', () => {
    expect(fett('strasse', alle[0])).toEqual(['Straße']);
    expect(fett('uell', alle[0])).toEqual(['üll']);
    expect(markiere('Grüße, 😀 grüße', ['gruesse']).map((t) => t.text)).toEqual(['Grüße', ', 😀 ', 'grüße']);
  });
  it('kürzt lange Texte rund um den Treffer, ohne etwas zu verfälschen', () => {
    const lang = e('2026-01-01', `${'Wort '.repeat(100)}Schmetterling ${'Ende '.repeat(100)}`);
    const s = ausschnitt(lang, 'schmetterling').map((t) => t.text).join('');
    expect(s).toMatch(/^… Wort .*Schmetterling Ende .* …$/);
    expect(s.length).toBeLessThan(190);
    expect(ausschnitt(e('2026-01-01', 'kurz'), 'kurz')).toEqual([{ text: 'kurz', treffer: true }]);
    expect(fett('x', e('2026-01-01', 'x'.repeat(500)))[0]).toHaveLength(500);
  });
  it('bleibt bei vielen Einträgen schnell', () => {
    const viele = Array.from({ length: 5000 }, (_, i) => e('2020-01-01', `${'Heute war ein schöner Tag im Grünen. '.repeat(25)}${i}`));
    const index = baueIndex(viele);
    const t = performance.now();
    expect(suche(index, 'schöner 4999')).toHaveLength(1);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('Einmal zuhören', () => {
  const baue = (online = true) => {
    const r = { start: vi.fn(), stop: vi.fn(), abort: vi.fn() } as unknown as Erkenner;
    const o = { onText: vi.fn(), onFertig: vi.fn(), onFehler: vi.fn() };
    const lauf = hoereEinmal({ erzeuge: () => r, sprache: 'de-DE', android: true, istOnline: () => online, ...o });
    const sage = (...t: string[]) => r.onresult!({ results: t.map((transcript) => Object.assign([{ transcript }], { isFinal: true })) });
    return { r, o, lauf, sage };
  };
  it('liefert das Gesprochene genau einmal, ohne Schlusspunkt', () => {
    const { r, o, sage } = baue();
    sage('Urlaub', 'Urlaub am See.');
    r.onend!();
    r.onend!();
    expect(o.onFertig.mock.calls).toEqual([['Urlaub am See']]);
    expect(r.start).toHaveBeenCalledTimes(1);
  });
  it('meldet Stille, Fehler und fehlendes Internet', () => {
    const a = baue();
    a.r.onend!();
    expect(a.o.onFehler).toHaveBeenCalledWith('nichts');
    const b = baue();
    b.r.onerror!({ error: 'not-allowed' });
    b.r.onend!();
    expect(b.o.onFehler.mock.calls).toEqual([['gesperrt']]);
    const c = baue(false);
    expect(c.o.onFehler).toHaveBeenCalledWith('offline');
    expect(c.r.start).not.toHaveBeenCalled();
  });
  it('schweigt nach dem Abbrechen', () => {
    const { r, o, lauf, sage } = baue();
    lauf.brichAb();
    sage('zu spät');
    r.onend!();
    expect(o.onText).not.toHaveBeenCalled();
    expect(o.onFertig).not.toHaveBeenCalled();
    expect(o.onFehler).not.toHaveBeenCalled();
  });
});
