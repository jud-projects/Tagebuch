import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { Speicherort } from '../speicherort/steuerung';
import type { Sperre } from './sperre';
import { Sperrbild } from './Sperrbild';

interface Props {
  sperre: Sperre;
  ort: Speicherort;
  sichere: () => Promise<unknown>;
  children: ReactNode;
}

/**
 * Zeigt das Tagebuch erst nach dem Entsperren. Beim späteren Sperren wird es nur ausgeblendet, nicht beendet:
 * Ein Bild, das gerade aus der Galerie kommt, geht so nicht verloren.
 */
export function Huelle({ sperre, ort, sichere, children }: Props) {
  const gesperrt = useSyncExternalStore(sperre.beobachte, () => sperre.gesperrt);
  const warOffen = useRef(!gesperrt);
  if (!gesperrt) warOffen.current = true;

  useEffect(() => {
    const wurzel = document.documentElement.classList;
    const wechsel = () => {
      if (document.visibilityState === 'hidden') {
        void sichere();
        // Sofort verdecken, auch wenn erst später gesperrt wird: So blitzt bei der Rückkehr nichts auf.
        if (sperre.an) wurzel.add('verdeckt');
        sperre.verlasse();
      } else {
        sperre.kehreZurueck();
        // Erst aufdecken, wenn ein fälliges Sperrbild auch gezeichnet ist.
        requestAnimationFrame(() => requestAnimationFrame(() => wurzel.remove('verdeckt')));
      }
    };
    // Dateiauswahl und Kamera-App verdecken die App, ohne dass man sie wirklich verlässt.
    const auswahl = (ev: MouseEvent) => ev.target instanceof HTMLInputElement && ev.target.type === 'file' && sperre.erwarteEigenesFenster();
    const anderes = (ev: StorageEvent) => sperre.gleicheAn(ev.key);
    window.addEventListener('storage', anderes);
    document.addEventListener('visibilitychange', wechsel);
    document.addEventListener('click', auswahl, true);
    return () => {
      window.removeEventListener('storage', anderes);
      document.removeEventListener('visibilitychange', wechsel);
      document.removeEventListener('click', auswahl, true);
    };
  }, [sperre, sichere]);

  useEffect(() => {
    document.documentElement.classList.toggle('gesperrt', gesperrt);
    window.dispatchEvent(new Event('sperrwechsel'));
  }, [gesperrt]);

  return (
    <>
      {warOffen.current && <div hidden={gesperrt}>{children}</div>}
      {gesperrt && <Sperrbild sperre={sperre} ort={ort} />}
    </>
  );
}
