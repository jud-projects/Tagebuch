import type { ReactNode } from 'react';
import { SPRACHEN, type Einstellungen, type Sprache } from '../lib/einstellungen';
import { Dialog } from './Dialog';
import { IconZu } from './Icons';

interface Props {
  /** Weitere Abschnitte, die Zugriff auf das Tagebuch brauchen. */
  children?: ReactNode;
  werte: Einstellungen;
  onAendern: (e: Einstellungen) => void;
  onZu: () => void;
}

export function Einstellungsseite({ werte, children, onAendern, onZu }: Props) {
  return (
    <Dialog titel="Einstellungen" klasse="einstellungen" onZu={onZu}>
      <div className="kalenderkopf">
        <h2>Einstellungen</h2>
        <button className="rund leise" onClick={onZu} aria-label="Einstellungen schließen" autoFocus>
          <IconZu />
        </button>
      </div>

      <section>
        <h3>Diktat</h3>
        <fieldset>
          <legend>Welches Deutsch sprichst du?</legend>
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
              Nach einer Sprechpause kommt ein Punkt oder Fragezeichen, dazu einfache Kommas. Das stimmt nicht immer und lässt
              sich danach ausbessern.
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
              „Punkt“, „Komma“, „Fragezeichen“, „Neue Zeile“, „Neuer Absatz“ und „Diktat beenden“ werden ausgeführt statt
              aufgeschrieben.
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
            <small>Damit steuerst du die App mit der Stimme, zum Beispiel „Zeig mir gestern“. Das Diktat geht auch ohne ihn.</small>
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
