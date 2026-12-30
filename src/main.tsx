import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Autosave } from './daten/autosave';
import { Datenbank } from './daten/datenbank';
import { ladeEinstellungen, zeigeFarbe } from './lib/einstellungen';
import { Speicherort } from './speicherort/steuerung';
import { Huelle } from './sperre/Huelle';
import { Sperre } from './sperre/sperre';
import './styles.css';

zeigeFarbe(ladeEinstellungen().farbe);
const wurzel = createRoot(document.getElementById('root')!);

async function start() {
  const db = await Datenbank.oeffne('tagebuch', () => location.reload());
  const kanal = new BroadcastChannel('tagebuch');
  const autosave = new Autosave(db, localStorage, (tag) => {
    kanal.postMessage(tag);
    ort.nachAenderung();
  });
  await autosave.stelleEntwuerfeWiederHer();

  const zuhoerer = new Set<() => void>();
  const melde = () => {
    zuhoerer.forEach((fn) => fn());
    kanal.postMessage(null);
  };
  const beiNeuem = (fn: () => void) => {
    zuhoerer.add(fn);
    return () => void zuhoerer.delete(fn);
  };
  db.beiVereint = melde;
  const sperre = new Sperre(localStorage);
  const sichere = () => autosave.sichere();
  const ort = new Speicherort(db, sichere, melde, () => sperre.erwarteEigenesFenster());

  // Bittet den Browser, die Daten bei Speicherknappheit nicht zu löschen.
  void navigator.storage?.persist?.();
  wurzel.render(
    <StrictMode>
      <Huelle sperre={sperre} ort={ort} sichere={sichere}>
        <App db={db} autosave={autosave} kanal={kanal} ort={ort} beiNeuem={beiNeuem} sperre={sperre} />
      </Huelle>
    </StrictMode>,
  );
}

start().catch((fehler) => {
  console.error(fehler);
  wurzel.render(
    <main className="startfehler">
      <h1>Das Tagebuch lässt sich gerade nicht öffnen</h1>
      <p>
        Der Browser gibt den Speicher nicht frei. Bitte schließe andere Fenster mit dem Tagebuch und verwende kein
        Inkognito-Fenster.
      </p>
      <button className="knopf haupt" onClick={() => location.reload()}>
        Noch einmal versuchen
      </button>
    </main>,
  );
});
