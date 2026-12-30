import type { ReactNode } from 'react';
import { FARBEN, SPRACHEN, type Einstellungen, type Farbe, type Sprache } from '../lib/einstellungen';
import { Dialog } from './Dialog';
import { IconHaken, IconZu } from './Icons';

interface Props {
  /** Weitere Abschnitte, die Zugriff auf das Tagebuch brauchen. */
  children?: ReactNode;
  werte: Einstellungen;
  onAendern: (e: Einstellungen) => void;
  onZu: () => void;
}

export function Einstellungsseite({ werte, children, onAendern, onZu }: Props) {
  const englisch = werte.sprache === 'en-US';
  return (
    <Dialog titel="Einstellungen" klasse="einstellungen" onZu={onZu}>
      <div className="kalenderkopf">
        <h2>Einstellungen</h2>
        <button className="rund leise" onClick={onZu} aria-label="Einstellungen schließen" autoFocus>
          <IconZu />
        </button>
      </div>

      <section>
        <h3>Farbe</h3>
        <fieldset>
          <legend>Welche Farbe soll das Tagebuch haben?</legend>
          <div className="farbwahl">
            {(Object.keys(FARBEN) as Farbe[]).map((f) => (
              <label key={f} className="wahl farbe">
                <input type="radio" name="farbe" checked={werte.farbe === f} onChange={() => onAendern({ ...werte, farbe: f })} />
                <span className="farbpunkt" data-farbe={f}>
                  <IconHaken />
                </span>
                {FARBEN[f].name}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section>
        <h3>Diktat</h3>
        <fieldset>
          <legend>In welcher Sprache diktierst du?</legend>
          {(Object.keys(SPRACHEN) as Sprache[]).map((s) => (
            <label key={s} className="wahl">
              <input type="radio" name="sprache" checked={werte.sprache === s} onChange={() => onAendern({ ...werte, sprache: s })} />
              {SPRACHEN[s]}
            </label>
          ))}
        </fieldset>
        <label className="wahl">
          <input
            type="checkbox"
            checked={werte.satzzeichen}
            onChange={(ev) => onAendern({ ...werte, satzzeichen: ev.target.checked })}
          />
          <span>
            Satzzeichen automatisch setzen
            <small>
              Nach einer Sprechpause kommt ein Punkt oder Fragezeichen, dazu {englisch ? 'wenige' : 'einfache'} Kommas. Das
              stimmt nicht immer und lässt sich danach ausbessern.
            </small>
          </span>
        </label>
        <label className="wahl">
          <input
            type="checkbox"
            checked={werte.steuerwoerter}
            onChange={(ev) => onAendern({ ...werte, steuerwoerter: ev.target.checked })}
          />
          <span>
            Gesprochene Satzzeichen
            <small>
              {englisch
                ? '„Period“, „Comma“, „Question mark“, „New line“, „New paragraph“ und „Stop dictation“'
                : '„Punkt“, „Komma“, „Fragezeichen“, „Neue Zeile“, „Neuer Absatz“ und „Diktat beenden“'}{' '}
              werden ausgeführt statt aufgeschrieben.
            </small>
          </span>
        </label>
      </section>

      <section>
        <h3>Datenschutz beim Sprechen</h3>
        <p>
          Beim Diktieren kann der Browser deine Stimme zur Texterkennung an Server von Google schicken (in Edge an
          Microsoft). Das Tagebuch selbst nimmt keinen Ton auf und speichert nur den Text. Wenn du das nicht möchtest, tippe
          deine Einträge einfach.
        </p>
      </section>

      <section>
        <h3>Untere Leiste</h3>
        <label className="wahl">
          <input type="checkbox" role="switch" checked={werte.kommando} onChange={(ev) => onAendern({ ...werte, kommando: ev.target.checked })} />
          <span>
            Knopf „Kommando“ anzeigen
            <small>Damit steuerst du die App mit der Stimme, zum Beispiel „Zeig mir gestern“, immer auf Deutsch. Das Diktat geht auch ohne ihn.</small>
          </span>
        </label>
      </section>

      {children}

      <section>
        <h3>Über</h3>
        <p>
          Ortsnamen: <a href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</a>,{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">CC BY 4.0</a>
        </p>
      </section>
    </Dialog>
  );
}
