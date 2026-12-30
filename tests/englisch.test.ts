import { afterEach, describe, expect, it, vi } from 'vitest';
import { wandleSteuerwoerter } from '../src/lib/diktattext';
import { ladeEinstellungen } from '../src/lib/einstellungen';
import { baueText } from '../src/lib/satzzeichen';

const diktat = (...stuecke: string[]) =>
  baueText('', stuecke.map((roh, i) => ({ roh, pause: i > 0 })), { steuerwoerter: true, automatisch: true, englisch: true, abschliessen: true }).text;

describe('englisches Diktat', () => {
  it.each([
    ['it was sunny period we went out full stop', 'it was sunny. We went out.'],
    ['milk comma bread', 'milk, bread'],
    ['how are you question mark new line fine', 'how are you?\nFine'],
    ['first part done new paragraph next', 'first part done\n\nNext'],
    ['it was a long period', 'it was a long period'],
    ['a new line', 'a new line'],
    ['Punkt', 'Punkt'],
  ])('%s', (roh, erwartet) => expect(wandleSteuerwoerter(roh, true)).toEqual({ text: erwartet, beenden: false }));

  it('beendet mit "stop dictation"', () =>
    expect(wandleSteuerwoerter('that was all period Stop dictation.', true)).toEqual({ text: 'that was all.', beenden: true }));

  it.each([
    [['we went to the lake', 'it was lovely'], 'We went to the lake. It was lovely.'],
    [['we wanted to swim', 'but it was cold'], 'We wanted to swim, but it was cold.'],
    [['we went to the', 'big lake'], 'We went to the big lake.'],
    [['where did we go last year'], 'Where did we go last year?'],
    [['do you remember that'], 'Do you remember that?'],
    [["what's for dinner"], "What's for dinner?"],
    [['what a lovely day'], 'What a lovely day.'],
    [['when we got home we slept'], 'When we got home we slept.'],
    // Deutsche Kommawörter bleiben unberührt.
    [['we were in Wenn yesterday'], 'We were in Wenn yesterday.'],
  ])('%j', (stuecke, erwartet) => expect(diktat(...stuecke)).toBe(erwartet));
});

describe('gespeicherte Sprache', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([['de-AT', 'de-DE'], ['de-CH', 'de-DE'], [undefined, 'de-DE'], ['en-US', 'en-US']])('%s wird %s', (alt, neu) => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ sprache: alt, kommando: false }) });
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(ladeEinstellungen()).toMatchObject({ sprache: neu, kommando: false });
  });
});
