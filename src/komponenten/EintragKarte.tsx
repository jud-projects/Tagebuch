import { useEffect, useLayoutEffect, useRef } from 'react';
import { geaendert, type Eintrag } from '../daten/typen';
import { IconPapierkorb } from './Icons';

interface Props {
  eintrag: Eintrag;
  fokus: boolean;
  onAendern: (e: Eintrag) => void;
  onLoeschen: () => void;
}

export function EintragKarte({ eintrag, fokus, onAendern, onLoeschen }: Props) {
  const feld = useRef<HTMLTextAreaElement>(null);

  // Das Textfeld wächst mit dem Text.
  useLayoutEffect(() => {
    const f = feld.current!;
    const passe = () => {
      f.style.height = 'auto';
      f.style.height = `${f.scrollHeight}px`;
    };
    passe();
    window.addEventListener('resize', passe);
    return () => window.removeEventListener('resize', passe);
  }, [eintrag.text]);

  useEffect(() => {
    if (!fokus) return;
    feld.current!.focus();
    feld.current!.scrollIntoView({ block: 'center' });
  }, [fokus]);

  return (
    <article className="karte">
      <div className="kartenkopf">
        <input
          type="time"
          aria-label="Uhrzeit"
          value={eintrag.uhrzeit}
          onChange={(ev) => ev.target.value && onAendern(geaendert(eintrag, { uhrzeit: ev.target.value }))}
        />
        <button className="rund leise" onClick={onLoeschen} aria-label="Eintrag löschen">
          <IconPapierkorb />
        </button>
      </div>
      <textarea
        ref={feld}
        rows={2}
        aria-label={`Eintrag von ${eintrag.uhrzeit} Uhr`}
        placeholder="Hier schreiben …"
        value={eintrag.text}
        onChange={(ev) => onAendern(geaendert(eintrag, { text: ev.target.value }))}
      />
    </article>
  );
}
