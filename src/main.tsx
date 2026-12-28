import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Autosave } from './daten/autosave';
import { Datenbank } from './daten/datenbank';
import './styles.css';

const wurzel = createRoot(document.getElementById('root')!);

async function start() {
  const db = await Datenbank.oeffne('tagebuch', () => location.reload());
  const kanal = new BroadcastChannel('tagebuch');
  const autosave = new Autosave(db, localStorage, (tag) => kanal.postMessage(tag));
  await autosave.stelleEntwuerfeWiederHer();
  // Bittet den Browser, die Daten bei Speicherknappheit nicht zu löschen.
  void navigator.storage?.persist?.();
  wurzel.render(
    <StrictMode>
      <App db={db} autosave={autosave} kanal={kanal} />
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
