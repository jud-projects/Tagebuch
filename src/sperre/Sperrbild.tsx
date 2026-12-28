import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { fehlertext } from '../komponenten/Ortswahl';
import type { Speicherort } from '../speicherort/steuerung';
import { pruefeFinger } from './finger';
import { dauer, PinFeld } from './PinFeld';
import { FRIST, type Sperre } from './sperre';

export function Sperrbild({ sperre, ort }: { sperre: Sperre; ort: Speicherort }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ansicht, setAnsicht] = useState<'pin' | 'vergessen' | 'aus'>('pin');
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [meldung, setMeldung] = useState('');
  const [prueft, setPrueft] = useState(false);
  const [, tick] = useState(0);

  // Als oberster Dialog, denn ein in der App noch offener würde sonst jede Eingabe hier verhindern.
  useEffect(() => {
    const d = ref.current!;
    const nachOben = () => {
      if (d.open) d.close();
      d.showModal();
    };
    nachOben();
    window.addEventListener('dialogoffen', nachOben);
    const uhr = setInterval(() => tick((n) => n + 1), 1000);
    return () => {
      window.removeEventListener('dialogoffen', nachOben);
      clearInterval(uhr);
      if (d.open) d.close();
    };
  }, []);

  const abbruch = useRef<AbortController | null>(null);
  const frageFinger = useCallback(async () => {
    if (!sperre.finger) return;
    abbruch.current?.abort();
    const a = (abbruch.current = new AbortController());
    if ((await pruefeFinger(sperre.finger, a.signal)) && !a.signal.aborted) sperre.entsperre();
  }, [sperre]);

  // Beim Öffnen und bei jeder Rückkehr gleich nach dem Finger fragen.
  useEffect(() => {
    const frage = () => document.visibilityState === 'visible' && void frageFinger();
    frage();
    document.addEventListener('visibilitychange', frage);
    return () => {
      document.removeEventListener('visibilitychange', frage);
      abbruch.current?.abort();
    };
  }, [frageFinger]);

  const pruefe = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!pin || prueft) return;
    setPrueft(true);
    setPin(''); // gleich leeren, damit schon Weitergetipptes stehen bleibt
    const e = await sperre.pruefe(pin);
    setPrueft(false);
    if (e === 'richtig') return sperre.entsperre();
    setMeldung(e === 'falsch' ? 'Die PIN stimmt nicht.' : '');
  };

  const pruefeCode = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!code || prueft) return;
    setPrueft(true);
    const ok = await sperre.pruefeCode(code);
    setPrueft(false);
    if (ok) setAnsicht('aus');
    else setMeldung('Der Code stimmt nicht. Bitte vergleiche ihn noch einmal mit deinem Zettel.');
  };

  const mitGoogle = async () => {
    setMeldung('');
    try {
      await ort.ladeAnmeldung();
      await ort.verbinde();
      sperre.frageRuecksetzenAn(FRIST.google);
    } catch (f) {
      setMeldung(fehlertext(f, ort.konto));
    }
  };

  // Googles Anmeldung muss schon geladen sein, sonst blockiert der Browser das Fenster.
  useEffect(() => {
    if (ansicht === 'vergessen' && ort.ort === 'drive') ort.ladeAnmeldung().catch(() => {});
  }, [ansicht, ort]);

  const warte = sperre.wartezeit;
  const frist = sperre.ruecksetzfrist;
  return (
    <dialog ref={ref} className="sperrbild" aria-label="Tagebuch gesperrt" onCancel={(ev) => ev.preventDefault()} onClose={() => sperre.gesperrt && !ref.current?.open && ref.current?.showModal()}>
      <div className="dialoginhalt">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
        <h1>Mein Tagebuch</h1>
        {ansicht === 'pin' && (
          <>
            <form onSubmit={(ev) => void pruefe(ev)}>
              <PinFeld name="PIN" wert={pin} onWert={setPin} fokus={!sperre.finger} />
              <button className="knopf haupt" disabled={prueft || warte > 0}>
                {prueft ? 'Einen Moment …' : 'Entsperren'}
              </button>
            </form>
            {(meldung || warte > 0) && !prueft && (
              <p className="warnung" role="alert">
                {meldung} {warte > 0 && `Nächster Versuch in ${dauer(warte)}.`}
              </p>
            )}
            {sperre.finger && (
              <button className="knopf" onClick={() => void frageFinger()}>
                Mit Fingerabdruck entsperren
              </button>
            )}
            <button className="knopf leise" onClick={() => { setMeldung(''); setAnsicht('vergessen'); }}>
              PIN vergessen?
            </button>
          </>
        )}
        {ansicht === 'vergessen' && (
          <>
            <p>Dein Tagebuch ist nicht verloren. Gib den Wiederherstellungscode ein, den du beim Einrichten aufgeschrieben hast.</p>
            <form onSubmit={(ev) => void pruefeCode(ev)}>
              <input
                className="pinfeld code" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                aria-label="Wiederherstellungscode" placeholder="XXXX-XXXX-XXXX" value={code} onChange={(ev) => setCode(ev.target.value)}
              />
              <button className="knopf haupt" disabled={prueft}>
                {prueft ? 'Einen Moment …' : 'Code prüfen'}
              </button>
            </form>
            {meldung && <p className="warnung" role="alert">{meldung}</p>}
            {frist === 0 ? (
              <button className="knopf" onClick={() => setAnsicht('aus')}>
                Sperre jetzt aufheben
              </button>
            ) : (
              <>
                {frist !== null && <p role="status">Die Sperre lässt sich in {dauer(frist)} hier aufheben. Wer vorher normal entsperrt, bricht das ab.</p>}
                {ort.ort === 'drive' && (frist === null || frist > FRIST.google) && (
                  <button className="knopf mehrzeilig" onClick={() => void mitGoogle()}>
                    Ohne Code: mit Google anmelden, 1 Stunde warten
                  </button>
                )}
                {frist === null && (
                  <button className="knopf leise mehrzeilig" onClick={() => sperre.frageRuecksetzenAn(FRIST.ohne)}>
                    Ohne Code: 24 Stunden warten
                  </button>
                )}
              </>
            )}
            <button className="knopf leise" onClick={() => { setMeldung(''); setAnsicht('pin'); }}>
              Zurück
            </button>
          </>
        )}
        {ansicht === 'aus' && (
          <>
            <p role="status">Geschafft. Die Sperre wird aufgehoben. In den Einstellungen kannst du danach eine neue PIN festlegen.</p>
            <button className="knopf haupt" onClick={() => sperre.schalteAus()}>
              Tagebuch öffnen
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
