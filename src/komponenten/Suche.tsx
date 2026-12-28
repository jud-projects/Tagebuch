import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Eintrag } from '../daten/typen';
import { datumLang, wochentag, type Tag } from '../lib/datum';
import type { Datenbank } from '../daten/datenbank';
import { ausschnitt, baueIndex, begriffe, suche, type Fund, type Suchindex } from '../lib/suche';
import { BildAnzeige } from './BildAnzeige';
import { Dialog } from './Dialog';
import { IconMikrofon, IconZu } from './Icons';
import { useZuhoeren } from './useZuhoeren';

interface Props {
  db: Datenbank;
  anfrage: string;
  heute: Tag;
  sprache: string;
  ladeAlle: () => Promise<Eintrag[]>;
  /** Per Kommando geöffnet: Die Tastatur soll die Treffer nicht verdecken. */
  ohneTastatur: boolean;
  onAnfrage: (a: string) => void;
  onWahl: (e: Eintrag) => void;
  onZu: () => void;
}

const SEITE = 50;

export function Suche({ db, anfrage, heute, sprache, ladeAlle, ohneTastatur, onAnfrage, onWahl, onZu }: Props) {
  const [index, setIndex] = useState<Suchindex | null>(null);
  const [anzahl, setAnzahl] = useState(SEITE);
  const feld = useRef<HTMLInputElement>(null);
  const zuhoeren = useZuhoeren();

  useEffect(() => {
    let da = true;
    void ladeAlle().then((e) => da && setIndex(baueIndex(e)));
    if (!ohneTastatur) feld.current!.select();
    return () => {
      da = false;
    };
    // Nur beim Öffnen laden: Während der Suche ändert sich das Tagebuch nicht.
  }, []);

  const setze = (text: string) => {
    setAnzahl(SEITE);
    onAnfrage(text);
  };

  // Tippen bleibt flüssig, auch wenn das Suchen in vielen Einträgen kurz dauert.
  const ruhig = useDeferredValue(anfrage);
  const ergebnis = useMemo(() => (index ? suche(index, ruhig, heute) : null), [index, ruhig, heute]);
  const gesucht = begriffe(ruhig).length > 0;
  const gesamt = ergebnis ? ergebnis.genau.length + ergebnis.aehnlich.length : 0;

  const sprich = () => {
    if (zuhoeren.hoert) return zuhoeren.beende();
    feld.current!.blur();
    zuhoeren.starte({ sprache, onText: setze, onFertig: setze });
  };

  const liste = (funde: Fund[]) => (
    <ul className="treffer">
      {funde.map(({ eintrag: e, marken }) => (
        <li key={e.id}>
          <button onClick={() => onWahl(e)}>
            <span className="trefferdatum">
              {wochentag(e.tag)}, {datumLang(e.tag)}, {e.uhrzeit}
            </span>
            <span className="treffertext">
              {ausschnitt(e, marken).map((t, i) => (t.treffer ? <mark key={i}>{t.text}</mark> : t.text))}
            </span>
            {ergebnis!.fotos && !!e.bilder?.length && (
              <span className="trefferbilder">
                {e.bilder.slice(0, 4).map((b) => (
                  <BildAnzeige key={b.id} db={db} id={b.id} art="vorschau" text="" />
                ))}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Dialog titel="Suche" klasse="seite" onZu={onZu}>
      <div className="suchkopf">
        <div className="kalenderkopf">
          <h2>Suche</h2>
          <button className="rund leise" onClick={onZu} aria-label="Suche schließen">
            <IconZu />
          </button>
        </div>
        <form
          role="search"
          className="suchzeile"
          onSubmit={(ev) => {
            ev.preventDefault();
            feld.current!.blur(); // Tastatur weg, Treffer sichtbar
          }}
        >
          <input
            ref={feld}
            type="search"
            aria-label="Suchwort"
            placeholder={zuhoeren.hoert ? 'Ich höre zu …' : 'Was suchst du?'}
            enterKeyHint="search"
            autoComplete="off"
            autoFocus={!ohneTastatur}
            value={anfrage}
            onChange={(ev) => {
              zuhoeren.brichAb();
              setze(ev.target.value);
            }}
          />
          <button type="button" className={`rund sprechen${zuhoeren.hoert ? ' an' : ''}`} onClick={sprich} aria-label={zuhoeren.hoert ? 'Zuhören beenden' : 'Suchwort sprechen'}>
            <IconMikrofon />
          </button>
        </form>
        {zuhoeren.meldung && <p className="warnung" role="alert">{zuhoeren.meldung}</p>}
        {ergebnis?.hinweis && <p className="verstanden">{ergebnis.hinweis}</p>}
        <p className="trefferzahl" role="status" aria-label="Suchergebnis">
          {!index
            ? 'Einen Moment …'
            : !gesucht
              ? 'Zum Beispiel „Oma“, „Fotos aus Italien“ oder „letzte Woche“.'
              : gesamt === 0
                ? 'Dazu wurde nichts gefunden.'
                : gesamt === 1
                  ? '1 Eintrag gefunden'
                  : `${gesamt} Einträge gefunden`}
        </p>
      </div>
      {ergebnis && ergebnis.genau.length > 0 && liste(ergebnis.genau.slice(0, anzahl))}
      {ergebnis && ergebnis.aehnlich.length > 0 && anzahl > ergebnis.genau.length && (
        <>
          <h3 className="aehnlich">Ähnliche Treffer</h3>
          {liste(ergebnis.aehnlich.slice(0, anzahl - ergebnis.genau.length))}
        </>
      )}
      {gesamt > anzahl && (
        <button className="knopf" onClick={() => setAnzahl(anzahl + SEITE)}>
          Mehr anzeigen
        </button>
      )}
    </Dialog>
  );
}
