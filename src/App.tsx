import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Autosave } from './daten/autosave';
import type { Datenbank } from './daten/datenbank';
import { bereiteBildVor } from './daten/bilder';
import { geaendert, istLeer, neuerEintrag, sortiert, type BildVerweis, type Eintrag } from './daten/typen';
import { Bildansicht } from './komponenten/Bildansicht';
import { Bestaetigung } from './komponenten/Bestaetigung';
import { EintragKarte, type Auftrag } from './komponenten/EintragKarte';
import { Kommandofenster } from './komponenten/Kommandofenster';
import { Dialog } from './komponenten/Dialog';
import { IconBefehl, IconBuch, IconKalender, IconLinks, IconPlus, IconRechts, IconRegler, IconSuche } from './komponenten/Icons';
import { Einstellungsseite } from './komponenten/Einstellungsseite';
import { Kalender } from './komponenten/Kalender';
import { Sicherungsbereich } from './komponenten/Sicherungsbereich';
import { Leseansicht, type Lesestelle } from './komponenten/Leseansicht';
import { Ortsbereich, Willkommen } from './komponenten/Ortswahl';
import { Statuszeile } from './komponenten/Statuszeile';
import { Suche } from './komponenten/Suche';
import { ladeEinstellungen, speichereEinstellungen, zeigeFarbe } from './lib/einstellungen';
import { datumLang, heute, relativ, verschiebe, wochentag, type Tag } from './lib/datum';
import type { Position } from './lib/kameradaten';
import type { Kommando } from './lib/kommandos';
import { ortsname } from './lib/orte';
import type { Speicherort } from './speicherort/steuerung';
import { Sperrbereich } from './sperre/Sperrbereich';
import type { Sperre } from './sperre/sperre';

type Inhalt = { tag: Tag; eintraege: Eintrag[] } | null;

const anfangVon = (e: Eintrag): string => {
  const text = e.text.trim().replace(/\s+/g, ' ');
  return text ? (text.length > 80 ? `${text.slice(0, 80)} …` : text) : 'Eintrag ohne Text';
};

interface Props {
  db: Datenbank;
  autosave: Autosave;
  kanal: BroadcastChannel;
  ort: Speicherort;
  sperre: Sperre;
  /** Meldet, dass sich der Bestand ohne Zutun dieser Ansicht geändert hat. */
  beiNeuem: (fn: () => void) => () => void;
}

export function App({ db, autosave, kanal, ort, beiNeuem, sperre }: Props) {
  const [tag, setTag] = useState<Tag>(heute);
  const [bezug, setBezug] = useState<Tag>(heute);
  // Der Tag gehört zum Inhalt, damit nie Einträge eines anderen Tages angezeigt werden.
  const [inhalt, zeigeInhalt] = useState<Inhalt>(null);
  // Immer der neueste Stand, auch zwischen zwei Darstellungen. Sonst könnte ein gerade
  // fertig gewordenes Bild gleichzeitig getippten Text überschreiben (oder umgekehrt).
  const inhaltRef = useRef<Inhalt>(null);
  const setInhalt = useCallback((fn: (alt: Inhalt) => Inhalt) => {
    inhaltRef.current = fn(inhaltRef.current);
    zeigeInhalt(inhaltRef.current);
  }, []);
  const [offenesBild, setOffenesBild] = useState<{ eintragId: string; bildId: string } | null>(null);
  const [kalenderOffen, setKalenderOffen] = useState(false);
  const [einstellungenOffen, setEinstellungenOffen] = useState(false);
  const [einstellungen, setEinstellungen] = useState(ladeEinstellungen);
  const [zuLoeschen, setZuLoeschen] = useState<Eintrag | null>(null);
  const [fokus, setFokus] = useState<string | null>(null);
  const [gesucht, setGesucht] = useState<string | null>(null);
  const [sucheOffen, setSucheOffen] = useState(false);
  // Bleibt erhalten, damit man nach einem Treffer zur Trefferliste zurückkehren kann.
  const [anfrage, setAnfrage] = useState('');
  const [lesen, setLesen] = useState<Lesestelle | null>(null);
  /** Hier ging es aus der Leseansicht in die Tagesansicht. */
  const [lesezeichen, setLesezeichen] = useState<Lesestelle | null>(null);
  const [sucheOhneTastatur, setSucheOhneTastatur] = useState(false);
  const [kommando, setKommando] = useState<'hoeren' | 'hilfe' | null>(null);
  const [meldung, setMeldung] = useState<{ text: string } | null>(null);
  const kurzmeldung = useRef<HTMLParagraphElement>(null);
  const [auftrag, setAuftrag] = useState<Auftrag | null>(null);
  const [loeschwahl, setLoeschwahl] = useState(false);
  /** Wird ausgeführt, sobald die Einträge dieses Tages geladen sind. */
  const [vorhaben, setVorhaben] = useState<{ tag: Tag; art: Auftrag['art'] } | null>(null);
  const speicherort = useSyncExternalStore(ort.beobachte, () => ort.ort);
  const versuch = useSyncExternalStore(sperre.beobachte, () => sperre.versuchBemerkt);
  const bestaetigeVersuch = () => sperre.bestaetigeVersuch();
  const aktuellerTag = useRef(tag);
  aktuellerTag.current = tag;

  const lade = useCallback(
    async (t: Tag) => {
      await autosave.sichere();
      const eintraege = await db.eintraegeAm(t);
      autosave.kenne(eintraege);
      if (aktuellerTag.current !== t) return;
      setInhalt((alt) => {
        // Neue, noch leere Karten und gerade weitergeschriebener Text bleiben erhalten.
        const bisher = alt?.tag === t ? alt.eintraege : [];
        const zusammen = eintraege.map((e) => {
          const b = bisher.find((x) => x.id === e.id);
          return b && b.geaendert > e.geaendert ? b : e;
        });
        const neueLeere = bisher.filter((b) => istLeer(b) && !autosave.kennt(b.id));
        return { tag: t, eintraege: sortiert([...zusammen, ...neueLeere]) };
      });
    },
    [autosave, db, setInhalt],
  );

  useEffect(() => void lade(tag), [lade, tag]);
  useEffect(() => beiNeuem(() => void lade(aktuellerTag.current)), [beiNeuem, lade]);

  useEffect(() => {
    // null bedeutet: Es kann sich jeder Tag geändert haben.
    const anderesFenster = (ev: MessageEvent<Tag | null>) => {
      if (ev.data === null || ev.data === aktuellerTag.current) void lade(aktuellerTag.current);
    };
    const sichtbarkeit = () => {
      if (document.visibilityState === 'hidden') {
        void autosave.sichere();
        return;
      }
      const jetzt = heute();
      if (jetzt === bezug) return;
      setBezug(jetzt);
      // Über Nacht offen geblieben: wieder mit dem heutigen Tag beginnen.
      if (aktuellerTag.current === bezug) setTag(jetzt);
    };
    const sichern = () => void autosave.sichere();
    kanal.addEventListener('message', anderesFenster);
    document.addEventListener('visibilitychange', sichtbarkeit);
    window.addEventListener('pagehide', sichern);
    return () => {
      kanal.removeEventListener('message', anderesFenster);
      document.removeEventListener('visibilitychange', sichtbarkeit);
      window.removeEventListener('pagehide', sichern);
    };
  }, [autosave, bezug, kanal, lade]);

  const gehe = (ziel: Tag, eintragId: string | null = null) => {
    setFokus(null);
    setGesucht(eintragId);
    setAuftrag(null); // sonst liefe er bei der Rückkehr zu diesem Tag noch einmal
    setVorhaben(null);
    setTag(ziel);
  };

  const uebernimm = (e: Eintrag) => {
    setInhalt((i) => i && { ...i, eintraege: i.eintraege.map((x) => (x.id === e.id ? e : x)) });
    autosave.aendere(e);
  };

  const aendere = (id: string, neu: Parameters<typeof geaendert>[1]) => {
    const e = inhaltRef.current?.eintraege.find((x) => x.id === id);
    if (e) uebernimm(geaendert(e, neu));
  };

  /**
   * Ändert die Bilder eines Eintrags auf dem neuesten Stand. Inzwischen kann weitergeschrieben, der Tag
   * gewechselt oder der Eintrag gelöscht worden sein. Meldet false, wenn es den Eintrag nicht mehr gibt.
   */
  const aendereBilder = async (ausgang: Eintrag, fn: (alt: BildVerweis[]) => BildVerweis[]): Promise<boolean> => {
    const gespeichert = await autosave.stand(ausgang.id);
    if (gespeichert?.geloescht) return false;
    const e = inhaltRef.current?.eintraege.find((x) => x.id === ausgang.id) ?? gespeichert ?? ausgang;
    uebernimm(geaendert(e, { bilder: fn(e.bilder ?? []) }));
    return true;
  };

  /** Wirft einen Fehler, wenn das Bild nicht lesbar ist oder nicht gespeichert werden kann. */
  const fuegeBildHinzu = async (ausgang: Eintrag, datei: Blob, ebenAufgenommen: boolean, standort?: Promise<Position>) => {
    const { bild, verweis } = await bereiteBildVor(datei, ausgang.id, ebenAufgenommen);
    await db.speichereBild(bild);
    if (!(await aendereBilder(ausgang, (alt) => [...alt, verweis]))) return db.loescheBild(bild.id);
    if (!standort || verweis.position) return;
    // Das Foto ist schon sicher. Der Standort darf sich Zeit lassen oder ausbleiben.
    void standort
      .then(async (position) => {
        const ort = await ortsname(position);
        await aendereBilder(ausgang, (alt) =>
          alt.map((b) => (b.id === bild.id ? { ...b, position, ...(ort && b.ort === undefined && { ort }) } : b)),
        );
      })
      .catch(() => {});
  };

  const loescheBild = async (eintrag: Eintrag, bildId: string) => {
    const bilder = eintrag.bilder!;
    const i = bilder.findIndex((b) => b.id === bildId);
    const rest = bilder.filter((b) => b.id !== bildId);
    const naechstes = rest[Math.min(i, rest.length - 1)];
    aendere(eintrag.id, { bilder: rest });
    setOffenesBild(naechstes ? { eintragId: eintrag.id, bildId: naechstes.id } : null);
    // Die Bilddaten erst entfernen, wenn der Eintrag sicher ohne sie gespeichert ist.
    if (await autosave.sichere()) await db.loescheBild(bildId);
  };

  const legeAn = () => {
    // Ein noch leerer Eintrag wird weiterverwendet, statt leere Karten zu stapeln.
    const leer = eintraege?.find(istLeer);
    if (leer) {
      setFokus(null);
      requestAnimationFrame(() => setFokus(leer.id));
      return;
    }
    const e = neuerEintrag(tag);
    setInhalt((i) => ({ tag, eintraege: [...(i?.tag === tag ? i.eintraege : []), e] }));
    setFokus(e.id);
  };

  const fuehreAus = (k: Kommando) => {
    setKommando(null);
    const zeige = (ziel: Tag) => {
      const nah = relativ(ziel, bezug);
      setMeldung({ text: nah ?? `${wochentag(ziel)}, ${datumLang(ziel)}` });
      gehe(ziel);
    };
    switch (k.art) {
      case 'neu': {
        const ziel = k.tag ?? tag;
        setMeldung({ text: 'Neuer Eintrag' });
        if (ziel !== tag) gehe(ziel);
        return setVorhaben({ tag: ziel, art: 'diktat' });
      }
      case 'bild':
        setMeldung({ text: k.kamera ? 'Foto machen' : 'Bild hinzufügen' });
        return setVorhaben({ tag, art: k.kamera ? 'kamera' : 'bild' });
      case 'tag':
        return zeige(k.tag);
      case 'naechster':
        return zeige(verschiebe(tag, 1));
      case 'vorheriger':
        return zeige(verschiebe(tag, -1));
      case 'kalender':
        setMeldung({ text: 'Kalender' });
        return setKalenderOffen(true);
      case 'suche':
        setMeldung({ text: `Suche nach „${k.text}“` });
        setAnfrage(k.text);
        setSucheOhneTastatur(true);
        return setSucheOffen(true);
      case 'hilfe':
        return setKommando('hilfe');
      case 'loeschen': {
        const da = inhaltRef.current?.tag === tag ? inhaltRef.current.eintraege.filter((e) => !istLeer(e)) : [];
        if (!da.length) return setMeldung({ text: 'An diesem Tag gibt es keinen Eintrag zum Löschen.' });
        setMeldung({ text: 'Eintrag löschen' });
        return da.length === 1 ? setZuLoeschen(da[0]) : setLoeschwahl(true);
      }
    }
  };

  useEffect(() => {
    if (!vorhaben || inhalt?.tag !== vorhaben.tag) return;
    setVorhaben(null);
    const da = inhalt.eintraege;
    // Diktat beginnt in einem neuen Eintrag, ein Bild kommt zum letzten vorhandenen.
    let ziel = vorhaben.art === 'diktat' ? da.find(istLeer) : da.at(-1);
    if (!ziel) {
      ziel = neuerEintrag(vorhaben.tag);
      const neu = ziel;
      setInhalt((i) => i && { ...i, eintraege: [...i.eintraege, neu] });
    }
    setFokus(null);
    setAuftrag({ eintragId: ziel.id, art: vorhaben.art });
  }, [vorhaben, inhalt, setInhalt]);

  useEffect(() => {
    if (!meldung) return;
    // Neu einblenden, damit die Meldung auch über einem gerade geöffneten Fenster liegt.
    if (kurzmeldung.current!.matches(':popover-open')) kurzmeldung.current!.hidePopover();
    kurzmeldung.current!.showPopover();
    const uhr = setTimeout(() => setMeldung(null), 3000);
    return () => clearTimeout(uhr);
  }, [meldung]);

  const loesche = async () => {
    const e = zuLoeschen!;
    setZuLoeschen(null);
    await autosave.loesche(e);
    setInhalt((i) => i && { ...i, eintraege: i.eintraege.filter((x) => x.id !== e.id) });
  };

  const eintraege = inhalt?.tag === tag ? inhalt.eintraege : null;
  const bildEintrag = offenesBild && eintraege?.find((e) => e.id === offenesBild.eintragId);
  const nah = relativ(tag, bezug);

  return (
    <div className="app">
      <header>
        <div className="kopfzeile">
          <button className="rund leise" data-erneuern onClick={() => setLesen({ tag, oben: 0 })} aria-label="Alles lesen">
            <IconBuch />
          </button>
          <Statuszeile autosave={autosave} ort={ort} />
          <button className="rund leise" onClick={() => setEinstellungenOffen(true)} aria-label="Einstellungen">
            <IconRegler />
          </button>
        </div>
        <div className="tagwahl" data-erneuern>
          <button className="rund" onClick={() => gehe(verschiebe(tag, -1))} aria-label="Vorheriger Tag">
            <IconLinks />
          </button>
          <button className="datum" onClick={() => setKalenderOffen(true)} aria-label={`${wochentag(tag)}, ${datumLang(tag)}. Kalender öffnen`}>
            <span className="wochentag">{nah ? `${nah}, ${wochentag(tag)}` : wochentag(tag)}</span>
            <span className="datumzahl">{datumLang(tag)}</span>
          </button>
          <button className="rund" onClick={() => gehe(verschiebe(tag, 1))} aria-label="Nächster Tag">
            <IconRechts />
          </button>
        </div>
        <div className="ruecksprung">
          {lesezeichen?.tag === tag && (
            <button className="heute" onClick={() => setLesen(lesezeichen)}>
              Weiterlesen
            </button>
          )}
          {tag !== bezug && (
            <button className="heute" data-erneuern onClick={() => gehe(bezug)}>
              Zurück zu heute
            </button>
          )}
        </div>
      </header>

      <main>
        {eintraege?.length === 0 && (
          <div className="leer">
            <p>{tag === bezug ? 'Wie war dein Tag?' : 'An diesem Tag steht noch nichts.'}</p>
          </div>
        )}
        {eintraege?.map((e) => (
          <EintragKarte
            key={e.id}
            db={db}
            eintrag={e}
            einstellungen={einstellungen}
            fokus={fokus === e.id}
            gesucht={gesucht === e.id}
            auftrag={auftrag?.eintragId === e.id ? auftrag : null}
            onAendern={(neu) => aendere(e.id, neu)}
            onBild={(datei, eben, standort) => fuegeBildHinzu(e, datei, eben, standort)}
            onBildOeffnen={(bildId) => setOffenesBild({ eintragId: e.id, bildId })}
            onLoeschen={() => setZuLoeschen(e)}
          />
        ))}
      </main>

      <nav>
        <button className="knopf" data-erneuern onClick={() => setKalenderOffen(true)}>
          <IconKalender /> Kalender
        </button>
        <button className="knopf haupt" data-erneuern onClick={legeAn} disabled={!eintraege}>
          <IconPlus /> Neuer Eintrag
        </button>
        <button
          className="knopf"
          data-erneuern
          onClick={() => {
            setSucheOhneTastatur(false);
            setSucheOffen(true);
          }}
        >
          <IconSuche /> Suche
        </button>
        {einstellungen.kommando && (
          <button className="knopf befehl" onClick={() => setKommando('hoeren')}>
            <IconBefehl /> Kommando
          </button>
        )}
      </nav>

      {versuch && (
        <Dialog titel="Hinweis zur Sperre" onZu={bestaetigeVersuch}>
          <h2>Jemand wollte die Sperre aufheben</h2>
          <p>Seit du zuletzt hier warst, wurde „PIN vergessen“ benutzt. Weil du jetzt normal entsperrt hast, ist das abgebrochen.</p>
          <button className="knopf haupt" onClick={bestaetigeVersuch}>
            Verstanden
          </button>
        </Dialog>
      )}
      {speicherort === null && ort.driveMoeglich && <Willkommen ort={ort} />}
      {kalenderOffen && (
        <Kalender
          db={db}
          tag={tag}
          heute={bezug}
          vorher={() => autosave.sichere()}
          onWahl={(t) => {
            gehe(t);
            setKalenderOffen(false);
          }}
          onZu={() => setKalenderOffen(false)}
        />
      )}
      {offenesBild && bildEintrag?.bilder?.length && (
        <Bildansicht
          db={db}
          bilder={bildEintrag.bilder}
          bildId={offenesBild.bildId}
          onWechsel={(bildId) => setOffenesBild({ ...offenesBild, bildId })}
          onOrt={(bildId, ort) =>
            aendere(bildEintrag.id, { bilder: bildEintrag.bilder!.map((b) => (b.id === bildId ? { ...b, ort } : b)) })
          }
          onLoeschen={(bildId) => void loescheBild(bildEintrag, bildId)}
          onZu={() => setOffenesBild(null)}
        />
      )}
      {meldung && (
        <p className="kurzmeldung" role="status" aria-label="Kommando erkannt" popover="manual" ref={kurzmeldung}>
          {meldung.text}
        </p>
      )}
      {kommando && (
        <Kommandofenster
          key={kommando}
          heute={bezug}
          sprache="de-DE"
          nurHilfe={kommando === 'hilfe'}
          onKommando={fuehreAus}
          onZu={() => setKommando(null)}
        />
      )}
      {loeschwahl && (
        <Dialog titel="Welchen Eintrag löschen?" onZu={() => setLoeschwahl(false)}>
          <h2>Welchen Eintrag löschen?</h2>
          {eintraege?.filter((e) => !istLeer(e)).map((e) => (
            <button
              key={e.id}
              className="knopf auswahl"
              onClick={() => {
                setLoeschwahl(false);
                setZuLoeschen(e);
              }}
            >
              <strong>{e.uhrzeit}</strong> <span>{anfangVon(e)}</span>
            </button>
          ))}
          <button className="knopf leise" onClick={() => setLoeschwahl(false)}>
            Abbrechen
          </button>
        </Dialog>
      )}
      {sucheOffen && (
        <Suche
          db={db}
          anfrage={anfrage}
          ohneTastatur={sucheOhneTastatur}
          heute={bezug}
          sprache={einstellungen.sprache}
          ladeAlle={async () => {
            await autosave.sichere();
            return db.alleEintraege();
          }}
          onAnfrage={setAnfrage}
          onWahl={(e) => {
            setSucheOffen(false);
            gehe(e.tag, e.id);
          }}
          onZu={() => setSucheOffen(false)}
        />
      )}
      {lesen && (
        <Leseansicht
          db={db}
          start={lesen}
          heute={bezug}
          ladeAlle={async () => {
            await autosave.sichere();
            return db.alleEintraege();
          }}
          sichere={() => autosave.sichere()}
          beiNeuem={beiNeuem}
          onWahl={(e, stelle) => {
            setLesen(null);
            setLesezeichen(stelle);
            gehe(e.tag, e.id);
          }}
          onZu={() => {
            setLesen(null);
            setLesezeichen(null);
          }}
        />
      )}
      {einstellungenOffen && (
        <Einstellungsseite
          werte={einstellungen}
          onAendern={(neu) => {
            setEinstellungen(neu);
            speichereEinstellungen(neu);
            zeigeFarbe(neu.farbe);
          }}
          onZu={() => setEinstellungenOffen(false)}
        >
          <Sperrbereich sperre={sperre} />
          <Ortsbereich ort={ort} />
          <Sicherungsbereich
            db={db}
            vorher={() => autosave.sichere()}
            onEingespielt={() => {
              void lade(tag);
              kanal.postMessage(null);
              ort.nachAenderung();
            }}
          />
        </Einstellungsseite>
      )}
      {zuLoeschen && (
        <Bestaetigung
          titel="Eintrag löschen?"
          text={
            <>
              <p className="zitat">
                {zuLoeschen.uhrzeit} · {anfangVon(zuLoeschen)}
              </p>
              <p>Der Eintrag wird {zuLoeschen.bilder?.length ? 'mit seinen Bildern ' : ''}endgültig gelöscht und kann nicht zurückgeholt werden.</p>
            </>
          }
          ja="Ja, löschen"
          nein="Behalten"
          onJa={() => void loesche()}
          onNein={() => setZuLoeschen(null)}
        />
      )}
    </div>
  );
}
