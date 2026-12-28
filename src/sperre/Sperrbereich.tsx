import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Dialog } from '../komponenten/Dialog';
import { fingerMoeglich, richteFingerEin } from './finger';
import { dauer, PinFeld } from './PinFeld';
import { MIN_PIN, neuerCode, ZEITEN, type Minuten, type Sperre } from './sperre';

/** Abschnitt in den Einstellungen. */
export function Sperrbereich({ sperre }: { sperre: Sperre }) {
  useSyncExternalStore(sperre.beobachte, () => `${sperre.an} ${sperre.nach} ${sperre.finger}`);
  const [dialog, setDialog] = useState<'einrichten' | 'aendern' | 'aus' | null>(null);
  const [moeglich, setMoeglich] = useState(false);
  const [meldung, setMeldung] = useState('');
  useEffect(() => void fingerMoeglich().then(setMoeglich), []);

  const schalteFinger = async (an: boolean) => {
    setMeldung('');
    if (!an) return sperre.setzeFinger(undefined);
    try {
      sperre.erwarteEigenesFenster();
      sperre.setzeFinger(await richteFingerEin());
    } catch {
      setMeldung('Das hat nicht geklappt. Prüfe, ob auf dem Gerät ein Fingerabdruck eingerichtet ist. Die PIN gilt weiter.');
    }
  };

  return (
    <section>
      <h3>App-Sperre</h3>
      {!sperre.an ? (
        <>
          <p>Fragt beim Öffnen nach einer PIN oder deinem Fingerabdruck. Gilt nur für dieses Gerät.</p>
          <button className="knopf" onClick={() => setDialog('einrichten')}>
            Sperre einrichten
          </button>
        </>
      ) : (
        <>
          <fieldset>
            <legend>Sperren, wenn ich die App verlasse</legend>
            {(Object.keys(ZEITEN).map(Number) as Minuten[]).map((m) => (
              <label key={m} className="wahl">
                <input type="radio" name="sperrzeit" checked={sperre.nach === m} onChange={() => sperre.setzeNach(m)} />
                {ZEITEN[m]}
              </label>
            ))}
          </fieldset>
          {(moeglich || sperre.finger) && (
            <label className="wahl">
              <input type="checkbox" checked={!!sperre.finger} onChange={(ev) => void schalteFinger(ev.target.checked)} />
              <span>
                Fingerabdruck verwenden
                <small>Oder die Gerätesperre des Handys. Die PIN funktioniert immer auch.</small>
              </span>
            </label>
          )}
          {meldung && <p className="warnung" role="alert">{meldung}</p>}
          <button className="knopf" onClick={() => sperre.sperre()}>
            Jetzt sperren
          </button>
          <button className="knopf" onClick={() => setDialog('aendern')}>
            PIN ändern
          </button>
          <button className="knopf" onClick={() => setDialog('aus')}>
            Sperre ausschalten
          </button>
        </>
      )}
      <Schutzumfang />
      {dialog === 'einrichten' && <Einrichten sperre={sperre} onZu={() => setDialog(null)} />}
      {(dialog === 'aendern' || dialog === 'aus') && <MitPin sperre={sperre} art={dialog} onZu={() => setDialog(null)} />}
    </section>
  );
}

const Schutzumfang = () => (
  <p>
    Die Sperre schützt vor neugierigen Blicken, wenn jemand dein entsperrtes Gerät in der Hand hat. Sie verschlüsselt das Tagebuch
    nicht: Wer Zugang zu deinem Google-Konto hat oder sich technisch auskennt, kann es trotzdem lesen.
  </p>
);

function NeuePin({ onPin, onZu }: { onPin: (pin: string) => Promise<void> | void; onZu: () => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [meldung, setMeldung] = useState('');
  const pruefe = (ev: FormEvent) => {
    ev.preventDefault();
    if (a.length < MIN_PIN) return setMeldung(`Die PIN braucht mindestens ${MIN_PIN} Ziffern.`);
    if (a !== b) return setMeldung('Die beiden Eingaben sind verschieden.');
    void onPin(a);
  };
  return (
    <form onSubmit={pruefe}>
      <PinFeld name="Neue PIN" wert={a} onWert={setA} fokus />
      <PinFeld name="Neue PIN wiederholen" wert={b} onWert={setB} />
      {meldung && <p className="warnung" role="alert">{meldung}</p>}
      <button className="knopf haupt">Weiter</button>
      <button type="button" className="knopf leise" onClick={onZu}>
        Abbrechen
      </button>
    </form>
  );
}

function Einrichten({ sperre, onZu }: { sperre: Sperre; onZu: () => void }) {
  const [pin, setPin] = useState('');
  const [code] = useState(neuerCode);
  const [notiert, setNotiert] = useState(false);
  const [arbeitet, setArbeitet] = useState(false);
  return (
    <Dialog titel="Sperre einrichten" onZu={() => !arbeitet && !pin && onZu()}>
      {!pin ? (
        <>
          <h2>PIN festlegen</h2>
          <p>Mindestens {MIN_PIN} Ziffern. Nimm am besten nicht dein Geburtsdatum.</p>
          <NeuePin onPin={setPin} onZu={onZu} />
        </>
      ) : (
        <>
          <h2>Diesen Code aufschreiben</h2>
          <p>Wenn du die PIN einmal vergisst, kommst du damit wieder hinein. Er wird nur dieses eine Mal gezeigt.</p>
          <p className="codeanzeige">{code}</p>
          <p>Schreib ihn auf Papier und bewahre ihn getrennt vom Handy auf.</p>
          <label className="wahl">
            <input type="checkbox" checked={notiert} onChange={(ev) => setNotiert(ev.target.checked)} />
            Ich habe den Code aufgeschrieben
          </label>
          <button
            className="knopf haupt"
            disabled={!notiert || arbeitet}
            onClick={() => {
              setArbeitet(true);
              void sperre.richteEin(pin, code).then(onZu);
            }}
          >
            {arbeitet ? 'Einen Moment …' : 'Sperre einschalten'}
          </button>
          <button className="knopf leise" onClick={onZu} disabled={arbeitet}>
            Abbrechen
          </button>
        </>
      )}
    </Dialog>
  );
}

/** PIN ändern und Ausschalten verlangen die bisherige PIN. */
function MitPin({ sperre, art, onZu }: { sperre: Sperre; art: 'aendern' | 'aus'; onZu: () => void }) {
  const [alt, setAlt] = useState('');
  const [stimmt, setStimmt] = useState(false);
  const [prueft, setPrueft] = useState(false);
  const [meldung, setMeldung] = useState('');
  const pruefe = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!alt || prueft) return;
    setPrueft(true);
    setAlt('');
    const e = await sperre.pruefe(alt);
    setPrueft(false);
    if (e !== 'richtig') {
      const w = sperre.wartezeit;
      return setMeldung(`${e === 'falsch' ? 'Die PIN stimmt nicht.' : ''} ${w ? `Nächster Versuch in ${dauer(w)}.` : ''}`);
    }
    if (art === 'aendern') return setStimmt(true);
    sperre.schalteAus();
    onZu();
  };
  return (
    <Dialog titel={art === 'aus' ? 'Sperre ausschalten' : 'PIN ändern'} onZu={onZu}>
      <h2>{art === 'aus' ? 'Sperre ausschalten' : 'PIN ändern'}</h2>
      {stimmt ? (
        <>
          <p>Dein Wiederherstellungscode bleibt derselbe.</p>
          <NeuePin onPin={(pin) => sperre.aenderePin(pin).then(onZu)} onZu={onZu} />
        </>
      ) : (
        <form onSubmit={(ev) => void pruefe(ev)}>
          <PinFeld name="Bisherige PIN" wert={alt} onWert={setAlt} fokus />
          {meldung && <p className="warnung" role="alert">{meldung}</p>}
          <button className="knopf haupt" disabled={prueft}>
            {prueft ? 'Einen Moment …' : 'Weiter'}
          </button>
          <button type="button" className="knopf leise" onClick={onZu}>
            Abbrechen
          </button>
          <p>PIN vergessen? Tippe auf „Jetzt sperren“ und dann auf „PIN vergessen?“.</p>
        </form>
      )}
    </Dialog>
  );
}
