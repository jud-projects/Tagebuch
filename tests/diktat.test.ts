import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Diktat, type Erkenner, type Phase } from '../src/lib/diktat';
import { fuegeAn, setzeEin, vereineErgebnisse, wandleSteuerwoerter } from '../src/lib/diktattext';

describe('Steuerwörter', () => {
  it.each([
    ['heute war ein schöner Tag Punkt morgen auch Punkt', 'heute war ein schöner Tag. Morgen auch.'],
    ['Milch Komma Brot Komma Käse', 'Milch, Brot, Käse'],
    ['wie geht es dir Fragezeichen gut Punkt', 'wie geht es dir? Gut.'],
    ['erstens neue Zeile zweitens Neuer Absatz ende', 'erstens\nZweitens\n\nEnde'],
    ['das macht 3 Komma 5 Kilometer', 'das macht 3,5 Kilometer'],
    ['schon fertig. Punkt weiter', 'schon fertig. Weiter'],
    ['Punkt', '.'],
  ])('%s', (roh, erwartet) => expect(wandleSteuerwoerter(roh).text).toBe(erwartet));

  it.each([
    'der Punkt ist mir wichtig', 'das war ein wichtiger Punkt', 'wir trafen uns Punkt 8 Uhr', 'Punkt Mitternacht knallte es',
    'da fehlt ein Komma', 'ich habe eine neue Zeile geschrieben', 'die Punkte und Kommas', 'Äpfel usw. und mehr',
    'ich will das Diktat beenden und schlafen', 'neuer Eintrag', 'zeig mir gestern', 'Eintrag löschen', 'suche nach Urlaub', 'öffne den Kalender',
  ])('bleibt gewöhnlicher Text: %s', (satz) => expect(wandleSteuerwoerter(satz)).toEqual({ text: satz, beenden: false }));

  it('beendet nur, wenn "Diktat beenden" am Schluss steht', () => {
    expect(wandleSteuerwoerter('das war alles Punkt Diktat beenden.')).toEqual({ text: 'das war alles.', beenden: true });
  });
});

describe('Einfügen', () => {
  it('setzt Abstände und Großschreibung', () => {
    expect(fuegeAn('', 'heute')).toBe('Heute');
    expect(fuegeAn('Es war schön.', 'dann')).toBe('Es war schön. Dann');
    expect(fuegeAn('Es war', 'schön')).toBe('Es war schön');
    expect(fuegeAn('Am 3.', 'März')).toBe('Am 3. März');
    expect(fuegeAn('Es war schön ', '.')).toBe('Es war schön.');
    expect(fuegeAn('Text', '')).toBe('Text');
  });
  it('fügt mitten im Satz ein', () => {
    expect(setzeEin('Ich war heute', 'im Garten')).toEqual({ text: 'Ich war heute im Garten', marke: 13 });
    expect(setzeEin('Ich war heute', '. Ende')).toEqual({ text: 'Ich war heute. Ende', marke: 13 });
    expect(setzeEin('', 'Rest')).toEqual({ text: 'Rest', marke: 0 });
  });
});

describe('Doppelte Ergebnisse', () => {
  it('erkennt wachsende Zwischenstände auf Android', () => {
    expect(vereineErgebnisse(['ich', 'ich war', 'ich war heute', 'ich war heute im Garten'], true)).toBe('ich war heute im Garten');
    expect(vereineErgebnisse(['wir geh', 'wir gehen'], true)).toBe('wir gehen');
    expect(vereineErgebnisse(['das ist schön', 'Das ist schon spät'], true)).toBe('Das ist schon spät');
  });
  it('behält getrennte Sätze und echte Wiederholungen', () => {
    expect(vereineErgebnisse(['es regnet', 'wir bleiben drinnen heute'], true)).toBe('es regnet wir bleiben drinnen heute');
    expect(vereineErgebnisse(['nein', 'nein nein'], false)).toBe('nein nein nein');
    expect(vereineErgebnisse(['sehr sehr schön'], true)).toBe('sehr sehr schön');
  });
});

class Attrappe implements Erkenner {
  static alle: Attrappe[] = [];
  static get letzte() { return Attrappe.alle.at(-1)!; }
  lang = ''; continuous = false; interimResults = false; maxAlternatives = 0;
  onstart: Erkenner['onstart'] = null; onresult: Erkenner['onresult'] = null;
  onerror: Erkenner['onerror'] = null; onend: Erkenner['onend'] = null;
  gestoppt = false; abgebrochen = false;
  constructor() { Attrappe.alle.push(this); }
  start() { this.onstart?.(); }
  stop() { this.gestoppt = true; }
  abort() { this.abgebrochen = true; }
  sage(texte: string | string[], final = false) {
    this.onresult?.({ results: [texte].flat().map((transcript) => Object.assign([{ transcript }], { isFinal: final })) });
  }
}

describe('Diktat', () => {
  let text: string;
  let phasen: [Phase, string?][];
  let online: boolean;
  const neu = (o: Partial<ConstructorParameters<typeof Diktat>[0]> = {}) =>
    new Diktat({
      erzeuge: () => new Attrappe(), sprache: 'de-DE', android: true, steuerwoerter: true, automatisch: false, amZeilenende: true, istOnline: () => online, davor: '',
      onText: (t) => (text = t), onPhase: (p, f) => phasen.push(f ? [p, f] : [p]), ...o,
    });
  const pause = () => { Attrappe.letzte.onend?.(); vi.advanceTimersByTime(200); };

  beforeEach(() => { vi.useFakeTimers(); Attrappe.alle = []; text = ''; phasen = []; online = true; });
  afterEach(() => vi.useRealTimers());

  it('läuft über Sprechpausen weiter, ohne etwas zu verdoppeln', () => {
    neu().starte();
    expect(Attrappe.letzte).toMatchObject({ lang: 'de-DE', interimResults: true, continuous: false });
    Attrappe.letzte.sage('heute');
    Attrappe.letzte.sage('heute war es');
    expect(text).toBe('Heute war es');
    Attrappe.letzte.sage(['heute', 'heute war es', 'heute war es schön'], true);
    Attrappe.letzte.sage(['heute', 'heute war es', 'heute war es schön'], true);
    pause();
    Attrappe.letzte.sage('Punkt', true);
    pause();
    vi.advanceTimersByTime(5000); // so lange wartet Chrome auf Sprache
    Attrappe.letzte.onerror?.({ error: 'no-speech' });
    pause();
    Attrappe.letzte.sage('wir waren im Garten', true);
    expect(text).toBe('Heute war es schön. Wir waren im Garten');
    expect(Attrappe.alle).toHaveLength(4);
    expect(phasen).toEqual([['startet'], ['hoert']]);
  });

  it('behält ein nie bestätigtes letztes Ergebnis', () => {
    neu({ davor: 'Alt.' }).starte();
    Attrappe.letzte.sage('nur vorläufig');
    pause();
    Attrappe.letzte.sage('danach', true);
    expect(text).toBe('Alt. Nur vorläufig danach');
  });

  it('wartet beim Beenden auf das letzte Ergebnis, aber nicht ewig', () => {
    const d = neu();
    d.starte();
    Attrappe.letzte.sage('fast');
    d.beende();
    expect(Attrappe.letzte.gestoppt).toBe(true);
    Attrappe.letzte.sage('fast fertig', true);
    Attrappe.letzte.onend?.();
    vi.advanceTimersByTime(5000);
    expect(text).toBe('Fast fertig');
    expect(Attrappe.alle).toHaveLength(1);

    const e = neu();
    e.starte();
    e.beende();
    vi.advanceTimersByTime(2500);
    expect(phasen.at(-1)).toEqual(['aus']);
    expect(Attrappe.letzte.abgebrochen).toBe(true);
  });

  it('schreibt nach dem Abbrechen nichts mehr', () => {
    const d = neu();
    d.starte();
    const r = Attrappe.letzte;
    r.sage('eins');
    d.brichAb();
    r.sage('eins zwei', true);
    r.onend?.();
    vi.advanceTimersByTime(1000);
    expect(text).toBe('Eins');
    expect(Attrappe.alle).toHaveLength(1);
  });

  it('beendet auf "Diktat beenden", erst wenn es bestätigt ist', () => {
    neu().starte();
    Attrappe.letzte.sage('gute Nacht Diktat beenden');
    expect(Attrappe.letzte.gestoppt).toBe(false);
    Attrappe.letzte.sage('gute Nacht Diktat beenden', true);
    Attrappe.letzte.onend?.();
    vi.advanceTimersByTime(1000);
    expect(text).toBe('Gute Nacht');
    expect(phasen.at(-1)).toEqual(['aus']);
  });

  it('schreibt Steuerwörter aus, wenn sie abgeschaltet sind', () => {
    neu({ steuerwoerter: false }).starte();
    Attrappe.letzte.sage('Punkt Diktat beenden', true);
    pause();
    expect(text).toBe('Punkt Diktat beenden');
    expect(Attrappe.alle).toHaveLength(2);
  });

  it.each([['not-allowed', 'gesperrt'], ['service-not-allowed', 'gesperrt'], ['audio-capture', 'mikrofon'], ['network', 'dienst'], ['language-not-supported', 'sprache']])(
    'meldet %s verständlich und behält den Text', (error, erwartet) => {
      neu().starte();
      Attrappe.letzte.sage('bleibt');
      Attrappe.letzte.onerror?.({ error });
      Attrappe.letzte.onend?.();
      vi.advanceTimersByTime(5000);
      expect(phasen.at(-1)).toEqual(['aus', erwartet]);
      expect(text).toBe('Bleibt');
      expect(Attrappe.alle).toHaveLength(1);
    });

  it('erkennt fehlendes Internet vor und während des Diktats', () => {
    online = false;
    neu().starte();
    expect(phasen).toEqual([['aus', 'offline']]);
    expect(Attrappe.alle).toHaveLength(0);
    online = true;
    neu().starte();
    online = false;
    pause();
    expect(phasen.at(-1)).toEqual(['aus', 'offline']);
  });

  it('gibt auf, wenn die Erkennung immer sofort abbricht', () => {
    neu().starte();
    for (let i = 0; i < 10 && phasen.at(-1)![0] !== 'aus'; i++) { Attrappe.letzte.onend?.(); vi.advanceTimersToNextTimer(); }
    expect(phasen.at(-1)).toEqual(['aus', 'dienst']);
  });

  it('hört nach langer Stille auf', () => {
    neu().starte();
    for (let i = 0; i < 40 && phasen.at(-1)![0] !== 'aus'; i++) { vi.advanceTimersByTime(6000); pause(); }
    expect(phasen.at(-1)).toEqual(['aus', 'stille']);
  });

  it('setzt Satzzeichen nach Pausen und am Ende', () => {
    const d = neu({ automatisch: true });
    d.starte();
    Attrappe.letzte.sage('heute war es sehr schön');
    vi.advanceTimersByTime(1600);
    Attrappe.letzte.sage('heute war es sehr schön', true); // Bestätigung ohne neuen Text zählt nicht als Sprechen
    pause();
    Attrappe.letzte.sage('wir waren am See');
    expect(text).toBe('Heute war es sehr schön. Wir waren am See');
    vi.advanceTimersByTime(3000);
    pause();
    Attrappe.letzte.sage('weil die Sonne schien', true);
    d.beende();
    Attrappe.letzte.onend?.();
    expect(text).toBe('Heute war es sehr schön. Wir waren am See, weil die Sonne schien.');
  });

  it('setzt kein Schlusszeichen beim Abbrechen oder mitten in einer Zeile', () => {
    const a = neu({ automatisch: true });
    a.starte();
    Attrappe.letzte.sage('das ist ein Satz', true);
    a.brichAb();
    expect(text).toBe('Das ist ein Satz');
    const b = neu({ automatisch: true, amZeilenende: false });
    b.starte();
    Attrappe.letzte.sage('das ist ein Satz', true);
    b.beende();
    Attrappe.letzte.onend?.();
    expect(text).toBe('Das ist ein Satz');
  });

  it('erkennt am Computer Pausen innerhalb einer Sitzung', () => {
    neu({ automatisch: true, android: false }).starte();
    Attrappe.letzte.sage(['es war ein Tag']);
    vi.advanceTimersByTime(500);
    Attrappe.letzte.sage(['es war ein Tag', 'voller Freude']);
    vi.advanceTimersByTime(2500);
    Attrappe.letzte.sage(['es war ein Tag', 'voller Freude', 'dann kam Regen']);
    expect(text).toBe('Es war ein Tag voller Freude. Dann kam Regen');
  });
});
