import { describe, expect, it, vi } from 'vitest';
import type { Erkenner } from '../src/lib/diktat';
import { neuerEintrag, type Eintrag } from '../src/daten/typen';
import { ausschnitt, baueIndex, begriffe, markiere, suche, verstehe } from '../src/lib/suche';
import { stamm, staemme } from '../src/lib/wortformen';
import { liesZeit, zeitraumText } from '../src/lib/zeitangabe';
import { hoereEinmal } from '../src/lib/zuhoeren';

const e = (tag: string, text: string, mehr: Partial<Eintrag> = {}): Eintrag => ({ ...neuerEintrag(tag), text, ...mehr });
const alle = [
  e('2025-07-02', 'Die Straße nach Müllheim war gesperrt.'),
  e('2026-01-10', 'STRASSE geräumt, viel Schnee'),
  e('2026-08-03', 'Urlaub am See', { bilder: [{ id: '1', breite: 1, hoehe: 1, ort: 'Zürich' }] }),
  e('2026-12-28', 'Im Café mit Oma.\nDanach Spaziergang'),
];
const HEUTE = '2026-12-28';
const finde = (q: string) => suche(baueIndex(alle), q, HEUTE).genau.map((x) => x.eintrag.tag);
const fett = (q: string, x: Eintrag) => ausschnitt(x, begriffe(q)).filter((t) => t.treffer).map((t) => t.text);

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
    expect(ausschnitt(alle[2], ['zuerich'])).toEqual([{ text: 'Foto: ', treffer: false }, { text: 'Zürich', treffer: true }]);
  });
  it('markiert genau die Stelle im Originaltext', () => {
    expect(fett('strasse', alle[0])).toEqual(['Straße']);
    expect(fett('uell', alle[0])).toEqual(['üll']);
    expect(markiere('Grüße, 😀 grüße', ['gruesse']).map((t) => t.text)).toEqual(['Grüße', ', 😀 ', 'grüße']);
  });
  it('kürzt lange Texte rund um den Treffer, ohne etwas zu verfälschen', () => {
    const lang = e('2026-01-01', `${'Wort '.repeat(100)}Schmetterling ${'Ende '.repeat(100)}`);
    const s = ausschnitt(lang, ['schmetterling']).map((t) => t.text).join('');
    expect(s).toMatch(/^… Wort .*Schmetterling Ende .* …$/);
    expect(s.length).toBeLessThan(190);
    expect(ausschnitt(e('2026-01-01', 'kurz'), ['kurz'])).toEqual([{ text: 'kurz', treffer: true }]);
    expect(fett('x', e('2026-01-01', 'x'.repeat(500)))[0]).toHaveLength(500);
  });
  it('bleibt bei vielen Einträgen schnell', () => {
    const viele = Array.from({ length: 5000 }, (_, i) => e('2020-01-01', `${'Heute war ein schöner Tag im Grünen. '.repeat(25)}${i}`));
    const index = baueIndex(viele);
    const t = performance.now();
    expect(suche(index, 'schöner 4999', HEUTE).genau).toHaveLength(1);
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

describe('Zeitangaben', () => {
  const lies = (s: string, heute = HEUTE) => {
    const w = s.split(' ');
    const z = liesZeit(w, 0, heute);
    return z && z.laenge === w.length ? `${z.von} ${z.bis}` : null;
  };
  it.each([
    ['gestern', '2026-12-27 2026-12-27'],
    ['letzte woche', '2026-12-21 2026-12-27'],
    ['in der letzten woche', '2026-12-21 2026-12-27'],
    ['diese woche', '2026-12-28 2027-01-03'],
    ['letztes wochenende', '2026-12-26 2026-12-27'],
    ['letzten monat', '2026-11-01 2026-11-30'],
    ['letztes jahr', '2025-01-01 2025-12-31'],
    ['in den letzten drei tagen', '2026-12-25 2026-12-28'],
    ['vor 2 tagen', '2026-12-26 2026-12-26'],
    ['vor einem monat', '2026-11-01 2026-11-30'],
    ['letzten sommer', '2026-06-01 2026-08-31'],
    ['im winter', '2026-12-01 2027-02-28'],
    ['letzten winter', '2025-12-01 2026-02-28'],
    ['sommer 2024', '2024-06-01 2024-08-31'],
    ['im maerz', '2026-03-01 2026-03-31'],
    ['im jaenner 2025', '2025-01-01 2025-01-31'],
    ['am 12 maerz', '2026-03-12 2026-03-12'],
    ['12 maerz 2024', '2024-03-12 2024-03-12'],
    ['31.12', '2025-12-31 2025-12-31'],
    ['3.5.24', '2024-05-03 2024-05-03'],
    ['29 februar', '2024-02-29 2024-02-29'],
    ['am montag', '2026-12-28 2026-12-28'],
    ['letzten montag', '2026-12-21 2026-12-21'],
    ['an weihnachten', '2026-12-24 2026-12-26'],
    ['ostern 2025', '2025-04-18 2025-04-21'],
    ['im jahr 2023', '2023-01-01 2023-12-31'],
    ['seit maerz', '2026-03-01 2026-12-28'],
    ['von maerz bis mai 2024', '2024-03-01 2024-05-31'],
    ['zwischen november und februar', '2025-11-01 2026-02-28'],
  ])('%s', (s, erwartet) => expect(lies(s)).toBe(erwartet));
  it.each(['30 februar 2025', 'haus', 'in der', 'letzte nacht', '12', 'vor dem haus', '99.99'])('keine Zeit: %s', (s) => expect(lies(s)).toBeNull());
  it('meint mitten im Sommer mit "letzten Sommer" den vorigen', () => {
    expect(lies('letzten sommer', '2026-07-10')).toBe('2025-06-01 2025-08-31');
    expect(lies('diesen sommer', '2026-07-10')).toBe('2026-06-01 2026-08-31');
    expect(lies('diesen winter', '2026-01-10')).toBe('2025-12-01 2026-02-28');
    expect(lies('letzten monat', '2026-01-10')).toBe('2025-12-01 2025-12-31');
  });
  it('beschreibt Zeiträume lesbar', () => {
    expect(zeitraumText({ von: '2025-01-01', bis: '2025-12-31' })).toBe('2025');
    expect(zeitraumText({ von: '2026-03-01', bis: '2026-03-31' })).toBe('März 2026');
  });
});

describe('Wortformen', () => {
  it.each([['Haus', 'Häuser'], ['Garten', 'Gärten'], ['Kind', 'Kindern'], ['Baum', 'Bäume'], ['Frau', 'Frauen'], ['Blume', 'Blumen'], ['schön', 'schönes']])(
    '%s und %s haben denselben Stamm', (a, b) => expect(stamm(a)).toBe(stamm(b)));
  it('kennt häufige unregelmäßige Verben und ae-Schreibweise', () => {
    const gemeinsam = (a: string, b: string) => staemme(a).some((x) => staemme(b).includes(x));
    expect(gemeinsam('ging', 'gehen')).toBe(true);
    expect(gemeinsam('gegessen', 'aß')).toBe(true);
    expect(gemeinsam('haeuser', 'Haus')).toBe(true);
    expect(gemeinsam('Maus', 'Haus')).toBe(false);
  });
});

describe('Verstehende Suche', () => {
  const foto = (ort?: string) => ({ bilder: [{ id: 'b', breite: 1, hoehe: 1, ort }] });
  const buch = [
    e('2026-08-10', 'Alte Häuser am Hafen', foto('Rom, Italien')),
    e('2026-07-05', 'Unser Haus wird gestrichen', foto()),
    e('2026-07-01', 'Das Haus war leer'),
    e('2026-05-01', 'Im Mai blüht alles', foto('Graz')),
    e('2025-07-07', 'Haus am Meer in Italien', foto('Venedig, Italien')),
    e('2025-03-03', 'Fotos sortiert, langer Spaziergang'),
    e('2024-02-02', 'Hochhäuser in Stuttgart'),
  ];
  const s = (q: string) => {
    const r = suche(baueIndex(buch), q, HEUTE);
    return { genau: r.genau.map((f) => f.eintrag.tag), aehnlich: r.aehnlich.map((f) => f.eintrag.tag), hinweis: r.hinweis };
  };
  it('trennt genaue und ähnliche Treffer', () => {
    expect(s('Haus')).toEqual({ genau: ['2026-07-05', '2026-07-01', '2025-07-07'], aehnlich: ['2026-08-10', '2024-02-02'], hinweis: '' });
    expect(s('Garten').aehnlich).toEqual([]);
  });
  it('versteht Fotos, Zeit und Wort zusammen', () => {
    expect(s('Fotos vom Haus letzten Sommer')).toEqual({
      genau: ['2026-07-05'], aehnlich: ['2026-08-10'], hinweis: 'Einträge mit Fotos · „Haus“ · 1. Juni 2026 bis 31. August 2026',
    });
    expect(s('zeig mir Bilder aus Italien').genau).toEqual(['2026-08-10', '2025-07-07']);
    expect(s('Haus ohne Fotos').genau).toEqual(['2026-07-01']);
    expect(s('letztes Jahr').genau).toEqual(['2025-07-07', '2025-03-03']);
  });
  it('sucht immer auch wörtlich', () => {
    expect(s('Fotos').genau).toEqual(['2026-08-10', '2026-07-05', '2026-05-01', '2025-07-07', '2025-03-03']);
    expect(s('Mai').genau).toContain('2026-05-01');
    // Jede bisherige wörtliche Suche findet weiterhin mindestens dasselbe.
    for (const q of ['das', 'in', 'im mai', 'war', 'haus am', 'fotos sortiert', 'e']) {
      const woertlich = buch.filter((x) => begriffe(q).every((b) => x.text.toLowerCase().includes(b))).map((x) => x.tag);
      expect(s(q).genau).toEqual(expect.arrayContaining(woertlich));
    }
  });
  it('gleicht Tippfehler nur aus, wenn sonst nichts passt', () => {
    expect(s('Spazirgang')).toMatchObject({ genau: [], aehnlich: ['2025-03-03'] });
    expect(s('Haxs').aehnlich).toEqual([]);
    const regen = baueIndex([e('2026-01-01', 'Regen'), e('2026-01-02', 'Reden')]);
    expect(suche(regen, 'Regen', HEUTE).aehnlich).toEqual([]);
  });
  it('hebt die gefundene Wortform hervor', () => {
    const f = suche(baueIndex(buch), 'Haus', HEUTE).aehnlich[0];
    expect(ausschnitt(f.eintrag, f.marken).filter((t) => t.treffer).map((t) => t.text)).toEqual(['Häuser']);
  });
  it('lässt nach dem Verstehen nur Sinnvolles übrig', () => {
    expect(verstehe('Suche nach Urlaub mit Oma', HEUTE)).toEqual({ begriffe: ['urlaub', 'oma'] });
    expect(verstehe('...', HEUTE)).toEqual({ begriffe: [] });
  });
});
