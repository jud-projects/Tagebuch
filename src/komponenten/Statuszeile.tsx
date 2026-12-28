import { useState, useSyncExternalStore } from 'react';
import type { Autosave } from '../daten/autosave';
import { Dialog } from './Dialog';
import { fehlertext } from './Ortswahl';
import type { Ortstatus, Speicherort } from '../speicherort/steuerung';

const ORT: Record<Ortstatus, [klasse: string, text: string]> = {
  aus: ['gespeichert', 'Auf diesem Gerät gespeichert'],
  fertig: ['gespeichert', 'In Google Drive gespeichert'],
  laeuft: ['speichert', 'Wird synchronisiert …'],
  offline: ['speichert', 'Offline, auf diesem Gerät gespeichert'],
  anmeldung: ['speichert', 'Anmeldung nötig'],
  voll: ['fehler', 'Google-Speicher ist voll, nur auf diesem Gerät gespeichert'],
  veraltet: ['fehler', 'Bitte App schließen und neu öffnen, es gibt eine neue Version'],
  fehler: ['speichert', 'Abgleich klappt gerade nicht, auf diesem Gerät gespeichert'],
};

export function Statuszeile({ autosave, ort }: { autosave: Autosave; ort: Speicherort }) {
  const lokal = useSyncExternalStore(autosave.beobachte, () => autosave.status);
  const fern = useSyncExternalStore(ort.beobachte, () => ort.status);
  const [meldung, setMeldung] = useState('');
  const [klasse, text] =
    lokal === 'fehler'
      ? ['fehler', 'Noch nicht gespeichert, bitte App offen lassen']
      : lokal === 'speichert' && fern !== 'anmeldung'
        ? ['speichert', 'Wird gespeichert …']
        : ORT[fern];
  return (
    <>
    <p className={`status ${klasse}`} role="status" aria-label="Speicherstatus">
      {text}
      {fern === 'anmeldung' && lokal !== 'fehler' && (
        <button className="anmelden" onClick={() => void ort.ladeAnmeldung().then(() => ort.verbinde()).catch((f) => setMeldung(fehlertext(f, ort.konto)))}>
          Anmelden
        </button>
      )}
    </p>
    {meldung && (
      <Dialog titel="Anmeldung" onZu={() => setMeldung('')}>
        <h2>Anmeldung hat nicht geklappt</h2>
        <p role="alert">{meldung}</p>
        <button className="knopf haupt" onClick={() => setMeldung('')}>
          Schließen
        </button>
      </Dialog>
    )}
    </>
  );
}
