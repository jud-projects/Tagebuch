import { useCallback, useEffect, useRef, useState } from 'react';
import { FEHLERTEXT, holeErkenner } from '../lib/diktat';
import { hoereEinmal } from '../lib/zuhoeren';

interface Start {
  sprache: string;
  onText: (text: string) => void;
  onFertig: (text: string) => void;
}

export function useZuhoeren() {
  const [hoert, setHoert] = useState(false);
  const [meldung, setMeldung] = useState('');
  const lauf = useRef<ReturnType<typeof hoereEinmal> | null>(null);

  const brichAb = useCallback(() => {
    lauf.current?.brichAb();
    lauf.current = null;
    setHoert(false);
  }, []);

  const starte = useCallback(
    ({ sprache, onText, onFertig }: Start) => {
      brichAb();
      setMeldung('');
      const erzeuge = holeErkenner();
      if (!erzeuge) return setMeldung(FEHLERTEXT.browser);
      setHoert(true);
      lauf.current = hoereEinmal({
        erzeuge,
        sprache,
        android: /Android/.test(navigator.userAgent),
        istOnline: () => navigator.onLine,
        onText,
        onFertig: (text) => {
          setHoert(false);
          onFertig(text);
        },
        onFehler: (f) => {
          setHoert(false);
          setMeldung(f === 'nichts' ? 'Ich habe nichts gehört. Bitte versuche es noch einmal.' : FEHLERTEXT[f]);
        },
      });
    },
    [brichAb],
  );

  const beende = useCallback(() => lauf.current?.beende(), []);

  useEffect(() => {
    const versteckt = () => document.visibilityState === 'hidden' && brichAb();
    document.addEventListener('visibilitychange', versteckt);
    return () => {
      document.removeEventListener('visibilitychange', versteckt);
      lauf.current?.brichAb();
    };
  }, [brichAb]);

  return { hoert, meldung, starte, beende, brichAb };
}
