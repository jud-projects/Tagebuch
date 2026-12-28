import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position } from '../lib/kameradaten';
import { holeStandort } from '../lib/standort';
import { Dialog } from './Dialog';
import { IconOrt, IconWechseln, IconZu } from './Icons';

const ORT_MERKEN = 'tagebuch.kamera.ort';

interface Props {
  onFoto: (foto: Blob, standort?: Promise<Position>) => void;
  /** Ausweichweg über die Kamera-App des Handys. */
  onKameraApp: () => void;
  onZu: () => void;
}

/**
 * Kamera innerhalb der App. Die Kamera-App des Handys würde Chrome in den Hintergrund schieben,
 * und Android beendet Chrome dort bei knappem Speicher. Das Foto ginge dann verloren.
 */
export function Kamera({ onFoto, onKameraApp, onZu }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [seite, setSeite] = useState<'environment' | 'user'>('environment');
  const [sichtbar, setSichtbar] = useState(true);
  const [bereit, setBereit] = useState(false);
  const [fehler, setFehler] = useState('');
  const [foto, setFoto] = useState<{ daten: Blob; url: string } | null>(null);
  const [mitOrt, setMitOrt] = useState(() => localStorage.getItem(ORT_MERKEN) === 'ja');
  const [ortMeldung, setOrtMeldung] = useState('');
  const standort = useRef<Promise<Position> | undefined>(undefined);

  useEffect(() => {
    // Auch hinter der App-Sperre bleibt die Kamera aus.
    const wechsel = () =>
      setSichtbar(document.visibilityState === 'visible' && !document.documentElement.classList.contains('gesperrt'));
    document.addEventListener('visibilitychange', wechsel);
    window.addEventListener('sperrwechsel', wechsel);
    return () => {
      document.removeEventListener('visibilitychange', wechsel);
      window.removeEventListener('sperrwechsel', wechsel);
    };
  }, []);

  // Im Hintergrund und während der Vorschau bleibt die Kamera aus.
  const an = sichtbar && !foto;
  useEffect(() => {
    if (!an) return;
    let beendet = false;
    let strom: MediaStream | undefined;
    const stoppe = () => strom?.getTracks().forEach((s) => s.stop());
    setBereit(false);
    setFehler('');
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: seite, width: { ideal: 2560 }, height: { ideal: 1920 } } })
      .then((s) => {
        strom = s;
        if (beendet) return stoppe();
        video.current!.srcObject = s;
      })
      .catch((e: DOMException) => {
        if (beendet) return;
        setFehler(
          e.name === 'NotAllowedError'
            ? 'Die Kamera ist gesperrt. Halte das Tagebuch-Symbol auf dem Startbildschirm gedrückt, tippe auf „App-Info“ und dann auf „Berechtigungen“. Im Browser geht es über das Symbol links neben der Adresse.'
            : e.name === 'NotFoundError'
              ? 'Dieses Gerät hat keine Kamera.'
              : 'Die Kamera lässt sich gerade nicht öffnen. Vielleicht verwendet sie eine andere App.',
        );
      });
    return () => {
      beendet = true;
      stoppe();
    };
  }, [an, seite]);

  useEffect(() => () => void (foto && URL.revokeObjectURL(foto.url)), [foto]);

  const frageStandort = useCallback(() => {
    setOrtMeldung('');
    const p = holeStandort();
    standort.current = p;
    p.catch((e: GeolocationPositionError) => {
      if (standort.current !== p) return;
      standort.current = undefined;
      if (e.code === e.PERMISSION_DENIED) {
        setMitOrt(false);
        localStorage.removeItem(ORT_MERKEN);
        setOrtMeldung('Der Standort ist gesperrt. Du kannst den Ort später beim Bild eintragen.');
      } else {
        setOrtMeldung('Der Standort wurde nicht gefunden. Du kannst den Ort später beim Bild eintragen.');
      }
    });
  }, []);

  // Früh anfragen, damit der Ort beim Auslösen meist schon da ist.
  useEffect(() => {
    if (mitOrt) frageStandort();
    else standort.current = undefined;
  }, [mitOrt, frageStandort]);

  const schalteOrt = () => {
    setOrtMeldung('');
    if (mitOrt) localStorage.removeItem(ORT_MERKEN);
    else localStorage.setItem(ORT_MERKEN, 'ja');
    setMitOrt(!mitOrt);
  };

  const loeseAus = () => {
    const v = video.current!;
    const flaeche = document.createElement('canvas');
    flaeche.width = v.videoWidth;
    flaeche.height = v.videoHeight;
    flaeche.getContext('2d')!.drawImage(v, 0, 0);
    flaeche.toBlob(
      (daten) => {
        flaeche.width = 0;
        if (daten) setFoto({ daten, url: URL.createObjectURL(daten) });
        else setFehler('Das Foto hat nicht geklappt. Bitte versuche es noch einmal.');
      },
      'image/jpeg',
      0.95,
    );
  };

  return (
    <Dialog titel="Kamera" klasse="bildansicht kamera" onZu={onZu}>
      <div className="bildkopf">
        <button className="ortschalter" aria-pressed={mitOrt} onClick={schalteOrt}>
          <IconOrt /> {mitOrt ? 'Ort notieren: an' : 'Ort notieren: aus'}
        </button>
        <button className="rund" onClick={onZu} aria-label="Kamera schließen">
          <IconZu />
        </button>
      </div>
      {ortMeldung && <p className="kamerahinweis" role="status">{ortMeldung}</p>}
      <div className="bildflaeche">
        {fehler ? (
          <div className="kamerafehler" role="alert">
            <p>{fehler}</p>
            <button className="knopf" onClick={onKameraApp}>
              Kamera-App des Handys verwenden
            </button>
          </div>
        ) : foto ? (
          <img src={foto.url} alt="Aufgenommenes Foto" />
        ) : (
          <video ref={video} autoPlay playsInline muted onLoadedData={() => setBereit(true)} />
        )}
      </div>
      <div className="bildfuss">
        {foto ? (
          <>
            <button className="knopf" onClick={() => setFoto(null)}>
              Noch einmal
            </button>
            <button className="knopf haupt" onClick={() => onFoto(foto.daten, standort.current)}>
              Foto verwenden
            </button>
          </>
        ) : (
          !fehler && (
            <>
              <span className="platz" />
              <button className="ausloeser" onClick={loeseAus} disabled={!bereit} aria-label="Foto aufnehmen" />
              <button className="rund" onClick={() => setSeite(seite === 'user' ? 'environment' : 'user')} aria-label="Kamera wechseln">
                <IconWechseln />
              </button>
            </>
          )
        )}
      </div>
    </Dialog>
  );
}
