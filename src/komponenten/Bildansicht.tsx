import { useRef, useState } from 'react';
import type { Datenbank } from '../daten/datenbank';
import type { BildVerweis } from '../daten/typen';
import { aufnahmeort, aufnahmezeit } from '../lib/unterschrift';
import { Bestaetigung } from './Bestaetigung';
import { BildAnzeige } from './BildAnzeige';
import { Dialog } from './Dialog';
import { IconLinks, IconPapierkorb, IconRechts, IconZu } from './Icons';

interface Props {
  db: Datenbank;
  bilder: BildVerweis[];
  bildId: string;
  onWechsel: (id: string) => void;
  /** Ohne diese beiden lässt sich das Bild nur ansehen. */
  onOrt?: (id: string, ort: string) => void;
  onLoeschen?: (id: string) => void;
  onZu: () => void;
}

const WISCHWEG = 50;

export function Bildansicht({ db, bilder, bildId, onWechsel, onOrt, onLoeschen, onZu }: Props) {
  const [frage, setFrage] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const i = Math.max(0, bilder.findIndex((b) => b.id === bildId));
  const gehe = (schritt: number) => {
    const ziel = bilder[i + schritt];
    if (ziel) onWechsel(ziel.id);
  };

  return (
    <Dialog titel="Bild" klasse="bildansicht" onZu={onZu}>
      <div className="bildkopf">
        {onLoeschen ? (
          <button className="rund" onClick={() => setFrage(true)} aria-label="Bild löschen">
            <IconPapierkorb />
          </button>
        ) : (
          <span className="platz" />
        )}
        <span>{bilder.length > 1 && `${i + 1} von ${bilder.length}`}</span>
        <button className="rund" onClick={onZu} aria-label="Bild schließen" autoFocus>
          <IconZu />
        </button>
      </div>
      <div
        className="bildflaeche"
        onTouchStart={(ev) => {
          // Mit zwei Fingern oder im vergrößerten Zustand wird gezoomt, nicht geblättert.
          const einzeln = ev.touches.length === 1 && (window.visualViewport?.scale ?? 1) < 1.05;
          start.current = einzeln ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
        }}
        onTouchEnd={(ev) => {
          if (!start.current) return;
          const dx = ev.changedTouches[0].clientX - start.current.x;
          const dy = ev.changedTouches[0].clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > WISCHWEG && Math.abs(dx) > Math.abs(dy) * 1.5) gehe(dx < 0 ? 1 : -1);
        }}
      >
        <BildAnzeige db={db} id={bilder[i].id} art="daten" text={`Bild ${i + 1} von ${bilder.length}`} />
      </div>
      <div className="unterschrift">
        {onOrt ? (
          <input
            type="text"
            aria-label="Aufnahmeort"
            placeholder="Ort ergänzen …"
            enterKeyHint="done"
            value={aufnahmeort(bilder[i])}
            onChange={(ev) => onOrt(bilder[i].id, ev.target.value)}
            onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
          />
        ) : (
          aufnahmeort(bilder[i])
        )}
        {aufnahmezeit(bilder[i]) && <p>{aufnahmezeit(bilder[i])}</p>}
      </div>
      {bilder.length > 1 && (
        <div className="bildfuss">
          <button className="rund" onClick={() => gehe(-1)} disabled={i === 0} aria-label="Vorheriges Bild">
            <IconLinks />
          </button>
          <button className="rund" onClick={() => gehe(1)} disabled={i === bilder.length - 1} aria-label="Nächstes Bild">
            <IconRechts />
          </button>
        </div>
      )}
      {frage && onLoeschen && (
        <Bestaetigung
          titel="Bild löschen?"
          text="Das Bild wird aus dem Tagebuch entfernt. In deiner Galerie ändert sich nichts."
          ja="Ja, löschen"
          nein="Behalten"
          onJa={() => {
            setFrage(false);
            onLoeschen(bilder[i].id);
          }}
          onNein={() => setFrage(false)}
        />
      )}
    </Dialog>
  );
}
