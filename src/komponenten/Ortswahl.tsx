import { useEffect, useState, useSyncExternalStore } from 'react';
import { AnmeldungGescheitert } from '../speicherort/google';
import { FalschesKonto, type Speicherort } from '../speicherort/steuerung';
import { Dialog } from './Dialog';

/** Verbindet mit Google Drive. Googles Anmeldung wird erst geladen, wenn dieser Schritt offen ist. */
function DriveVerbinden({ ort, onFertig }: { ort: Speicherort; onFertig: () => void }) {
  const [bereit, setBereit] = useState(false);
  const [arbeitet, setArbeitet] = useState(false);
  const [meldung, setMeldung] = useState('');

  const lade = () => {
    setMeldung('');
    ort.ladeAnmeldung().then(
      () => setBereit(true),
      () => setMeldung('Google ist gerade nicht erreichbar. Bitte prüfe die Internetverbindung.'),
    );
  };
  useEffect(lade, [ort]);

  const verbinde = () => {
    setMeldung('');
    setArbeitet(true);
    ort
      .verbinde()
      .then(onFertig, (f) => setMeldung(fehlertext(f, ort.konto)))
      .finally(() => setArbeitet(false));
  };

  return (
    <>
      <p>
        Es öffnet sich ein Fenster von Google. Wähle dort dein Konto und erlaube den Zugriff. Die App sieht in deinem Drive{' '}
        <strong>nur die Dateien, die sie selbst anlegt</strong>, und erfährt dein Passwort nicht.
      </p>
      <p>Gibt es dort schon ein Tagebuch, wird es gefunden und mit diesem Gerät zusammengeführt. Es wird nichts überschrieben.</p>
      {meldung && (
        <p className="warnung" role="alert">
          {meldung}
        </p>
      )}
      <button className="knopf haupt" onClick={bereit ? verbinde : lade} disabled={arbeitet || (!bereit && !meldung)}>
        {arbeitet ? 'Warte auf Google …' : bereit || !meldung ? 'Mit Google anmelden' : 'Noch einmal versuchen'}
      </button>
    </>
  );
}

export function fehlertext(f: unknown, konto?: string): string {
  if (f instanceof FalschesKonto) return `Das war ein anderes Konto. Dieses Tagebuch gehört zu ${konto}.`;
  if (f instanceof AnmeldungGescheitert) {
    if (f.grund === 'fenster') return 'Der Browser hat das Fenster von Google blockiert. Bitte erlaube Pop-ups für diese Seite.';
    if (f.grund === 'rechte') return 'Der Zugriff auf Google Drive wurde nicht erlaubt. Bitte setze im Fenster von Google das Häkchen dafür.';
    return 'Die Anmeldung wurde abgebrochen. Du kannst es einfach noch einmal versuchen.';
  }
  return 'Google Drive ist gerade nicht erreichbar. Bitte versuche es später noch einmal.';
}

/** Beim ersten Start. Lässt sich nicht wegtippen, weil davon abhängt, ob das Tagebuch gesichert ist. */
export function Willkommen({ ort }: { ort: Speicherort }) {
  const [schritt, setSchritt] = useState<'wahl' | 'drive' | 'geraet'>('wahl');
  const zurueck = (
    <button className="knopf leise" onClick={() => setSchritt('wahl')}>
      Zurück
    </button>
  );
  return (
    <Dialog titel="Speicherort wählen" onZu={() => setSchritt('wahl')}>
      {schritt === 'wahl' && (
        <>
          <h2>Wo soll dein Tagebuch liegen?</h2>
          <button className="knopf ortsknopf" onClick={() => setSchritt('drive')}>
            <strong>In deinem Google Drive</strong>
            <small>Empfohlen. Auf Handy und Computer gleich und sicher, falls ein Gerät verloren geht.</small>
          </button>
          <button className="knopf ortsknopf" onClick={() => setSchritt('geraet')}>
            <strong>Nur auf diesem Gerät</strong>
            <small>Ohne Konto, aber ohne Schutz vor Verlust.</small>
          </button>
          <p>Du kannst das später in den Einstellungen ändern.</p>
        </>
      )}
      {schritt === 'drive' && (
        <>
          <h2>Google Drive verbinden</h2>
          <DriveVerbinden ort={ort} onFertig={() => {}} />
          {zurueck}
        </>
      )}
      {schritt === 'geraet' && (
        <>
          <h2>Nur auf diesem Gerät?</h2>
          <Verlustwarnung />
          <button className="knopf haupt" onClick={() => ort.waehleGeraet()}>
            Nur hier speichern
          </button>
          {zurueck}
        </>
      )}
    </Dialog>
  );
}

const Verlustwarnung = () => (
  <p className="warnung">
    Geht das Gerät verloren oder kaputt oder werden die Browserdaten gelöscht, ist dein Tagebuch <strong>unwiederbringlich weg</strong>.
    Erstelle dann regelmäßig eine Sicherung in den Einstellungen.
  </p>
);

/** Abschnitt in den Einstellungen. */
export function Ortsbereich({ ort }: { ort: Speicherort }) {
  useSyncExternalStore(ort.beobachte, () => `${ort.ort} ${ort.status} ${ort.konto}`);
  const [dialog, setDialog] = useState<'verbinden' | 'trennen' | null>(null);
  const drive = ort.ort === 'drive';
  return (
    <section>
      <h3>Speicherort</h3>
      {drive ? (
        <>
          <p>
            Google Drive, Konto <strong className="konto">{ort.konto}</strong>. Der Abgleich läuft von selbst. In deinem Drive liegt der Ordner
            „Tagebuch“, darin auch die Datei „Tagebuch zum Lesen“. Bitte ändere dort nichts von Hand.
          </p>
          <p>Gelöschte Einträge und Bilder können noch etwa 30 Tage im Papierkorb und in alten Dateiversionen von Google Drive stehen.</p>
          <button className="knopf" onClick={() => setDialog('trennen')}>
            Google Drive trennen
          </button>
        </>
      ) : (
        <>
          <p>Dein Tagebuch liegt nur auf diesem Gerät.</p>
          <Verlustwarnung />
          {ort.driveMoeglich && (
            <button className="knopf" onClick={() => setDialog('verbinden')}>
              Google Drive verbinden
            </button>
          )}
        </>
      )}
      {dialog === 'verbinden' && (
        <Dialog titel="Google Drive verbinden" onZu={() => setDialog(null)}>
          <h2>Google Drive verbinden</h2>
          <DriveVerbinden ort={ort} onFertig={() => setDialog(null)} />
          <button className="knopf leise" onClick={() => setDialog(null)}>
            Abbrechen
          </button>
        </Dialog>
      )}
      {dialog === 'trennen' && (
        <Dialog titel="Google Drive trennen" onZu={() => setDialog(null)}>
          <h2>Google Drive trennen?</h2>
          <p>Das Tagebuch bleibt auf diesem Gerät und auch in deinem Google Drive erhalten. Neues wird aber nicht mehr abgeglichen.</p>
          <button
            className="knopf haupt"
            onClick={() => {
              ort.waehleGeraet();
              setDialog(null);
            }}
          >
            Trennen
          </button>
          <button className="knopf leise" onClick={() => setDialog(null)}>
            Verbunden bleiben
          </button>
        </Dialog>
      )}
    </section>
  );
}
