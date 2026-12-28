import { useCallback, useEffect, useRef, useState } from 'react';
import { Diktat, FEHLERTEXT, holeErkenner, type Phase } from '../lib/diktat';
import type { Einstellungen } from '../lib/einstellungen';
import { belege } from '../lib/ruhe';

interface Start {
  davor: string;
  amZeilenende: boolean;
  einstellungen: Einstellungen;
  onText: (bisMarke: string) => void;
}

export function useDiktat() {
  const [phase, setPhase] = useState<Phase>('aus');
  const [meldung, setMeldung] = useState('');
  const diktat = useRef<Diktat | null>(null);

  const starte = useCallback(({ davor, amZeilenende, einstellungen, onText }: Start) => {
    diktat.current?.brichAb();
    setMeldung('');
    const erzeuge = holeErkenner();
    if (!erzeuge) return setMeldung(FEHLERTEXT.browser);
    diktat.current = new Diktat({
      erzeuge,
      davor,
      amZeilenende,
      onText,
      sprache: einstellungen.sprache,
      steuerwoerter: einstellungen.steuerwoerter,
      automatisch: einstellungen.satzzeichen,
      android: /Android/.test(navigator.userAgent),
      istOnline: () => navigator.onLine,
      onPhase: (p, fehler) => {
        setPhase(p);
        if (fehler) setMeldung(FEHLERTEXT[fehler]);
      },
    });
    diktat.current.starte();
  }, []);

  const beende = useCallback(() => diktat.current?.beende(), []);
  const brichAb = useCallback(() => diktat.current?.brichAb(), []);

  useEffect(() => () => diktat.current?.brichAb(), []);

  const aktiv = phase !== 'aus';
  useEffect(() => {
    if (!aktiv) return;
    const gibFrei = belege();
    // Ohne Antippen würde sich sonst der Bildschirm abschalten und das Diktat beenden.
    let sperre: WakeLockSentinel | undefined;
    let vorbei = false;
    navigator.wakeLock?.request('screen').then(
      (s) => (vorbei ? void s.release() : (sperre = s)),
      () => {},
    );
    const versteckt = () => document.visibilityState === 'hidden' && beende();
    document.addEventListener('visibilitychange', versteckt);
    return () => {
      gibFrei();
      vorbei = true;
      void sperre?.release();
      document.removeEventListener('visibilitychange', versteckt);
    };
  }, [aktiv, beende]);

  return { phase, aktiv, meldung, starte, beende, brichAb };
}
