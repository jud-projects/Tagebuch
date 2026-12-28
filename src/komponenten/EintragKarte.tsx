import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BildNichtLesbar } from '../daten/bilder';
import type { Datenbank } from '../daten/datenbank';
import type { geaendert, Eintrag } from '../daten/typen';
import type { Position } from '../lib/kameradaten';
import { setzeEin } from '../lib/diktattext';
import type { Einstellungen } from '../lib/einstellungen';
import { aufnahmeort, aufnahmetag } from '../lib/unterschrift';
import { BildAnzeige } from './BildAnzeige';
import { Dialog } from './Dialog';
import { Kamera } from './Kamera';
import { IconBild, IconKamera, IconMikrofon, IconPapierkorb } from './Icons';
import { useDiktat } from './useDiktat';

// Androids Fotoauswahl entfernt den Aufnahmeort. Mit einem zusätzlichen allgemeinen Dateityp öffnet
// Chrome stattdessen die normale Dateiauswahl, die das unveränderte Foto liefert.
const BILDARTEN = /Android/.test(navigator.userAgent) ? 'image/*,application/octet-stream' : 'image/*';

/** Vom Kommando angestoßene Handlung. Jedes Objekt wird genau einmal ausgeführt. */
export interface Auftrag {
  eintragId: string;
  art: 'diktat' | 'bild' | 'kamera';
}

interface Props {
  db: Datenbank;
  eintrag: Eintrag;
  einstellungen: Einstellungen;
  fokus: boolean;
  /** Aus der Suche geöffnet: hinscrollen und kurz hervorheben. */
  gesucht: boolean;
  auftrag: Auftrag | null;
  onAendern: (neu: Parameters<typeof geaendert>[1]) => void;
  onBild: (datei: Blob, ebenAufgenommen: boolean, standort?: Promise<Position>) => Promise<void>;
  onBildOeffnen: (id: string) => void;
  onLoeschen: () => void;
}

export function EintragKarte({ db, eintrag, einstellungen, fokus, gesucht, auftrag, onAendern, onBild, onBildOeffnen, onLoeschen }: Props) {
  const feld = useRef<HTMLTextAreaElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  const kamera = useRef<HTMLInputElement>(null);
  const [kameraOffen, setKameraOffen] = useState(false);
  const [bildwahl, setBildwahl] = useState(false);
  const [offen, setOffen] = useState(0);
  const [meldung, setMeldung] = useState('');
  const bilder = eintrag.bilder ?? [];
  const diktat = useDiktat();
  // Merkt sich die Schreibmarke, weil das Feld beim Antippen des Mikrofons den Fokus verliert.
  const marke = useRef<number | null>(null);
  const leiste = useRef<HTMLDivElement>(null);

  const diktiere = () => {
    const text = eintrag.text;
    const stelle = Math.min(marke.current ?? text.length, text.length);
    const danach = text.slice(stelle);
    feld.current!.blur(); // Tastatur weg, damit der Text sichtbar bleibt
    diktat.starte({
      davor: text.slice(0, stelle),
      amZeilenende: /^[ \t]*(\n|$)/.test(danach),
      einstellungen,
      onText: (bisMarke) => {
        const neu = setzeEin(bisMarke, danach);
        marke.current = neu.marke;
        onAendernRef.current({ text: neu.text });
      },
    });
  };
  const onAendernRef = useRef(onAendern);
  onAendernRef.current = onAendern;

  useEffect(() => {
    // Die zuletzt gesprochene Zeile soll über der Diktatleiste sichtbar bleiben.
    if (!diktat.aktiv || marke.current !== eintrag.text.length) return;
    const verdeckt = feld.current!.getBoundingClientRect().bottom + 16 - leiste.current!.getBoundingClientRect().top;
    if (verdeckt > 0) window.scrollBy(0, verdeckt);
  }, [diktat.aktiv, eintrag.text]);

  // Das Textfeld wächst mit dem Text.
  useLayoutEffect(() => {
    const f = feld.current!;
    const passe = () => {
      f.style.height = 'auto';
      f.style.height = `${f.scrollHeight}px`;
    };
    passe();
    window.addEventListener('resize', passe);
    return () => window.removeEventListener('resize', passe);
  }, [eintrag.text]);

  useEffect(() => {
    if (!fokus) return;
    feld.current!.focus();
    feld.current!.scrollIntoView({ block: 'center' });
  }, [fokus]);

  const ausEingabe = (eingabe: HTMLInputElement) => {
    const dateien = [...(eingabe.files ?? [])];
    eingabe.value = ''; // damit dasselbe Bild noch einmal gewählt werden kann
    void nimmBilder(dateien, eingabe === kamera.current);
  };

  const karte = useRef<HTMLElement>(null);
  useEffect(() => {
    if (gesucht) karte.current!.scrollIntoView({ block: 'start' });
  }, [gesucht]);

  const erledigt = useRef<Auftrag | null>(null);
  useEffect(() => {
    if (!auftrag || erledigt.current === auftrag) return;
    erledigt.current = auftrag;
    karte.current!.scrollIntoView({ block: 'start' });
    if (auftrag.art === 'diktat') diktiere();
    else if (auftrag.art === 'kamera' && navigator.mediaDevices) setKameraOffen(true);
    // Galerie und Kamera-App öffnet der Browser nur nach einem Antippen.
    else setBildwahl(true);
  });

  const nimmBilder = async (dateien: Blob[], ebenAufgenommen: boolean, standort?: Promise<Position>) => {
    if (!dateien.length) return;
    setMeldung('');
    setOffen((n) => n + dateien.length);
    let unlesbar = 0;
    let nichtGespeichert = 0;
    // Nacheinander, weil große Fotos beim Verkleinern viel Arbeitsspeicher brauchen.
    for (const datei of dateien) {
      try {
        await onBild(datei, ebenAufgenommen, standort);
      } catch (fehler) {
        if (fehler instanceof BildNichtLesbar) unlesbar++;
        else nichtGespeichert++;
      }
      setOffen((n) => n - 1);
    }
    const teile = [];
    if (unlesbar) teile.push(`${unlesbar === 1 ? 'Ein Bild konnte' : `${unlesbar} Bilder konnten`} nicht gelesen werden. Bitte als JPG oder PNG versuchen.`);
    if (nichtGespeichert) teile.push(`${nichtGespeichert === 1 ? 'Ein Bild konnte' : `${nichtGespeichert} Bilder konnten`} nicht gespeichert werden. Vielleicht ist der Speicher des Geräts voll.`);
    setMeldung(teile.join(' '));
  };

  return (
    <article ref={karte} className={gesucht ? 'karte gesucht' : 'karte'}>
      <div className="kartenkopf">
        <input
          type="time"
          aria-label="Uhrzeit"
          value={eintrag.uhrzeit}
          onChange={(ev) => ev.target.value && onAendern({ uhrzeit: ev.target.value })}
        />
        <button className="rund leise" onClick={onLoeschen} aria-label="Eintrag löschen">
          <IconPapierkorb />
        </button>
      </div>
      {eintrag.fassungVon && (
        <div className="fassung" role="note">
          <p>
            <strong>Zweite Fassung.</strong> Diesen Eintrag gab es in zwei Varianten. Vergleiche sie und lösche, was du nicht
            brauchst.
          </p>
          <button className="knopf" onClick={() => onAendern({ fassungVon: undefined })}>
            Beide behalten
          </button>
        </div>
      )}
      <textarea
        ref={feld}
        rows={2}
        aria-label={`Eintrag von ${eintrag.uhrzeit} Uhr`}
        placeholder="Hier schreiben …"
        value={eintrag.text}
        onSelect={(ev) => {
          if (!diktat.aktiv) marke.current = ev.currentTarget.selectionStart;
        }}
        onChange={(ev) => {
          diktat.brichAb(); // Wer tippt, möchte nicht gleichzeitig diktieren.
          marke.current = ev.target.selectionStart;
          onAendern({ text: ev.target.value });
        }}
      />
      {bilder.length > 0 && (
        <div className="bilder">
          {bilder.map((b, i) => (
            <figure key={b.id}>
              <button onClick={() => onBildOeffnen(b.id)} aria-label={`Bild ${i + 1} von ${bilder.length} öffnen`}>
                <BildAnzeige db={db} id={b.id} art="vorschau" text="" />
              </button>
              {(aufnahmetag(b) || aufnahmeort(b)) && (
                <figcaption>
                  {aufnahmeort(b) && <span className="ort">{aufnahmeort(b)}</span>}
                  {aufnahmetag(b) && <span>{aufnahmetag(b)}</span>}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      {offen > 0 && (
        <p className="hinweis" aria-live="polite">
          {offen === 1 ? 'Bild wird vorbereitet …' : `${offen} Bilder werden vorbereitet …`}
        </p>
      )}
      {meldung && (
        <p className="hinweis warnung" role="alert">
          {meldung}
        </p>
      )}
      {diktat.meldung && (
        <p className="hinweis warnung" role="alert">
          {diktat.meldung}
        </p>
      )}
      <button className="knopf diktieren" onClick={diktiere} disabled={diktat.aktiv}>
        <IconMikrofon /> Diktieren
      </button>
      {diktat.aktiv && (
        <div ref={leiste} className="diktatleiste" role="group" aria-label="Diktat">
          <p role="status">
            <span className={`puls ${diktat.phase}`} />
            {{ startet: 'Einen Moment …', hoert: 'Ich höre zu …', endet: 'Wird fertig geschrieben …', aus: '' }[diktat.phase]}
          </p>
          <button className="knopf haupt" onClick={diktat.beende} disabled={diktat.phase === 'endet'}>
            Diktat beenden
          </button>
        </div>
      )}
      <div className="bildknoepfe">
        <button className="knopf" onClick={() => galerie.current!.click()}>
          <IconBild /> Bilder
        </button>
        <button className="knopf nurhandy" onClick={() => (navigator.mediaDevices ? setKameraOffen(true) : kamera.current!.click())}>
          <IconKamera /> Kamera
        </button>
      </div>
      <input ref={galerie} type="file" accept={BILDARTEN} multiple hidden data-testid="galerie" onChange={(ev) => ausEingabe(ev.target)} />
      <input ref={kamera} type="file" accept="image/*" capture="environment" hidden data-testid="kamera" onChange={(ev) => ausEingabe(ev.target)} />
      {bildwahl && (
        <Dialog titel="Bild hinzufügen" onZu={() => setBildwahl(false)}>
          <h2>Bild hinzufügen</h2>
          <button
            className="knopf gross"
            onClick={() => {
              setBildwahl(false);
              galerie.current!.click();
            }}
          >
            <IconBild /> Aus der Galerie
          </button>
          <button
            className="knopf gross nurhandy"
            onClick={() => {
              setBildwahl(false);
              if (navigator.mediaDevices) setKameraOffen(true);
              else kamera.current!.click();
            }}
          >
            <IconKamera /> Mit der Kamera
          </button>
          <button className="knopf leise" onClick={() => setBildwahl(false)}>
            Abbrechen
          </button>
        </Dialog>
      )}
      {kameraOffen && (
        <Kamera
          onFoto={(foto, standort) => {
            setKameraOffen(false);
            void nimmBilder([foto], true, standort);
          }}
          onKameraApp={() => {
            setKameraOffen(false);
            kamera.current!.click();
          }}
          onZu={() => setKameraOffen(false)}
        />
      )}
    </article>
  );
}
