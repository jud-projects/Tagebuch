import { useEffect, useRef, useState } from 'react';
import type { Tag } from '../lib/datum';
import { BEISPIELE, erkenneKommando, type Kommando } from '../lib/kommandos';
import { Dialog } from './Dialog';
import { IconBefehl, IconZu } from './Icons';
import { useZuhoeren } from './useZuhoeren';

interface Props {
  heute: Tag;
  sprache: string;
  /** Nur die Liste zeigen, nicht zuhören. */
  nurHilfe: boolean;
  onKommando: (k: Kommando) => void;
  onZu: () => void;
}

export function Kommandofenster({ heute, sprache, nurHilfe, onKommando, onZu }: Props) {
  const zuhoeren = useZuhoeren();
  const [text, setText] = useState('');
  const [unklar, setUnklar] = useState('');
  const gestartet = useRef(false);

  const hoere = () => {
    setText('');
    setUnklar('');
    zuhoeren.starte({
      sprache,
      onText: setText,
      onFertig: (gesagt) => {
        const k = erkenneKommando(gesagt, heute);
        if (k) onKommando(k);
        else setUnklar(gesagt);
      },
    });
  };

  useEffect(() => {
    if (nurHilfe || gestartet.current) return;
    gestartet.current = true;
    hoere();
  });

  return (
    <Dialog titel="Kommando" klasse="kommando" onZu={onZu}>
      <div className="kalenderkopf">
        <h2>{nurHilfe ? 'Das kannst du sagen' : 'Was soll ich tun?'}</h2>
        <button className="rund leise" onClick={onZu} aria-label="Kommando schließen">
          <IconZu />
        </button>
      </div>
      {zuhoeren.hoert && (
        <p className="gehoert" role="status">
          <span className="puls hoert" /> {text ? `„${text}“` : 'Ich höre zu …'}
        </p>
      )}
      {unklar && (
        <p role="alert">
          <strong>„{unklar}“</strong> habe ich nicht verstanden. Versuche es zum Beispiel so:
        </p>
      )}
      {zuhoeren.meldung && (
        <p className="warnung" role="alert">
          {zuhoeren.meldung}
        </p>
      )}
      <ul className="beispiele">
        {BEISPIELE.map(([satz, dazu]) => (
          <li key={satz}>
            „{satz}“{dazu && <small>{dazu}</small>}
          </li>
        ))}
      </ul>
      {!zuhoeren.hoert && (
        <button className="knopf haupt" onClick={hoere}>
          <IconBefehl /> {nurHilfe ? 'Kommando sprechen' : 'Noch einmal sprechen'}
        </button>
      )}
    </Dialog>
  );
}
