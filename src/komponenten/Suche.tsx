import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Eintrag } from '../daten/typen';
import { datumLang, wochentag, type Tag } from '../lib/datum';
import { ausschnitt, baueIndex, begriffe, suche, ZEITRAEUME, zeitraumVon, type Suchanfrage, type Suchindex, type Zeitraumart } from '../lib/suche';
import { Dialog } from './Dialog';
import { IconMikrofon, IconZu } from './Icons';
import { useZuhoeren } from './useZuhoeren';

interface Props {
  anfrage: Suchanfrage;
  heute: Tag;
  sprache: string;
  ladeAlle: () => Promise<Eintrag[]>;
  onAnfrage: (a: Suchanfrage) => void;
  onWahl: (e: Eintrag) => void;
  onZu: () => void;
}

const SEITE = 50;

export function Suche({ anfrage, heute, sprache, ladeAlle, onAnfrage, onWahl, onZu }: Props) {
  const [index, setIndex] = useState<Suchindex[] | null>(null);
  const [anzahl, setAnzahl] = useState(SEITE);
  const feld = useRef<HTMLInputElement>(null);
  const zuhoeren = useZuhoeren();
  const aktuell = useRef(anfrage);
  aktuell.current = anfrage;

  useEffect(() => {
    let da = true;
    void ladeAlle().then((e) => da && setIndex(baueIndex(e)));
    feld.current!.select();
    return () => {
      da = false;
    };
    // Nur beim Öffnen laden: Während der Suche ändert sich das Tagebuch nicht.
  }, []);

  const setze = (neu: Partial<Suchanfrage>) => {
    setAnzahl(SEITE);
    onAnfrage({ ...aktuell.current, ...neu });
  };

  // Tippen bleibt flüssig, auch wenn das Suchen in vielen Einträgen kurz dauert.
  const ruhig = useDeferredValue(anfrage);
  const treffer = useMemo(() => (index ? suche(index, ruhig.text, zeitraumVon(ruhig, heute)) : []), [index, ruhig, heute]);
  const gesucht = begriffe(ruhig.text).length > 0;

  const sprich = () => {
    if (zuhoeren.hoert) return zuhoeren.beende();
    feld.current!.blur();
    const uebernimm = (text: string) => setze({ text });
    zuhoeren.starte({ sprache, onText: uebernimm, onFertig: uebernimm });
  };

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
            autoFocus
            value={anfrage.text}
            onChange={(ev) => {
              zuhoeren.brichAb();
              setze({ text: ev.target.value });
            }}
          />
          <button type="button" className={`rund sprechen${zuhoeren.hoert ? ' an' : ''}`} onClick={sprich} aria-label={zuhoeren.hoert ? 'Zuhören beenden' : 'Suchwort sprechen'}>
            <IconMikrofon />
          </button>
        </form>
        {zuhoeren.meldung && <p className="warnung" role="alert">{zuhoeren.meldung}</p>}
        <label className="zeitraum">
          Zeitraum
          <select value={anfrage.art} onChange={(ev) => setze({ art: ev.target.value as Zeitraumart })}>
            {Object.entries(ZEITRAEUME).map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {anfrage.art === 'eigen' && (
          <div className="vonbis">
            <label>
              Von <input type="date" value={anfrage.von} onChange={(ev) => setze({ von: ev.target.value })} />
            </label>
            <label>
              Bis <input type="date" value={anfrage.bis} onChange={(ev) => setze({ bis: ev.target.value })} />
            </label>
          </div>
        )}
        <p className="trefferzahl" role="status" aria-label="Suchergebnis">
          {!index
            ? 'Einen Moment …'
            : !gesucht
              ? 'Gib ein Wort ein oder tippe auf das Mikrofon.'
              : treffer.length === 0
                ? 'Dazu wurde nichts gefunden.'
                : treffer.length === 1
                  ? '1 Eintrag gefunden'
                  : `${treffer.length} Einträge gefunden`}
        </p>
      </div>
      <ul className="treffer">
        {treffer.slice(0, anzahl).map((e) => (
          <li key={e.id}>
            <button onClick={() => onWahl(e)}>
              <span className="trefferdatum">
                {wochentag(e.tag)}, {datumLang(e.tag)}, {e.uhrzeit}
              </span>
              <span className="treffertext">
                {ausschnitt(e, ruhig.text).map((t, i) => (t.treffer ? <mark key={i}>{t.text}</mark> : t.text))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {treffer.length > anzahl && (
        <button className="knopf" onClick={() => setAnzahl(anzahl + SEITE)}>
          Mehr anzeigen
        </button>
      )}
    </Dialog>
  );
}
