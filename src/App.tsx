import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Autosave } from './daten/autosave';
import type { Datenbank } from './daten/datenbank';
import { neuerEintrag, sortiert, type Eintrag } from './daten/typen';
import { Bestaetigung } from './komponenten/Bestaetigung';
import { EintragKarte } from './komponenten/EintragKarte';
import { IconKalender, IconLinks, IconPlus, IconRechts } from './komponenten/Icons';
import { Kalender } from './komponenten/Kalender';
import { datumLang, heute, relativ, verschiebe, wochentag, type Tag } from './lib/datum';

const STATUSTEXT = {
  gespeichert: 'Auf diesem Gerät gespeichert',
  speichert: 'Wird gespeichert …',
  fehler: 'Noch nicht gespeichert, bitte App offen lassen',
};

interface Props {
  db: Datenbank;
  autosave: Autosave;
  kanal: BroadcastChannel;
}

export function App({ db, autosave, kanal }: Props) {
  const [tag, setTag] = useState<Tag>(heute);
  const [bezug, setBezug] = useState<Tag>(heute);
  // Der Tag gehört zum Inhalt, damit nie Einträge eines anderen Tages angezeigt werden.
  const [inhalt, setInhalt] = useState<{ tag: Tag; eintraege: Eintrag[] } | null>(null);
  const [kalenderOffen, setKalenderOffen] = useState(false);
  const [zuLoeschen, setZuLoeschen] = useState<Eintrag | null>(null);
  const [fokus, setFokus] = useState<string | null>(null);
  const status = useSyncExternalStore(autosave.beobachte, () => autosave.status);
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
        const neueLeere = bisher.filter((b) => b.erstellt === b.geaendert && !eintraege.some((e) => e.id === b.id));
        return { tag: t, eintraege: sortiert([...zusammen, ...neueLeere]) };
      });
    },
    [autosave, db],
  );

  useEffect(() => void lade(tag), [lade, tag]);

  useEffect(() => {
    const anderesFenster = (ev: MessageEvent<Tag>) => {
      if (ev.data === aktuellerTag.current) void lade(ev.data);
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

  const aendere = (e: Eintrag) => {
    setInhalt((i) => i && { ...i, eintraege: i.eintraege.map((x) => (x.id === e.id ? e : x)) });
    autosave.aendere(e);
  };

  const legeAn = () => {
    // Ein noch leerer Eintrag wird weiterverwendet, statt leere Karten zu stapeln.
    const leer = eintraege?.find((e) => !e.text.trim());
    if (leer) {
      setFokus(null);
      requestAnimationFrame(() => setFokus(leer.id));
      return;
    }
    const e = neuerEintrag(tag);
    setInhalt((i) => ({ tag, eintraege: [...(i?.tag === tag ? i.eintraege : []), e] }));
    setFokus(e.id);
  };

  const loesche = async () => {
    const e = zuLoeschen!;
    setZuLoeschen(null);
    await autosave.loesche(e);
    setInhalt((i) => i && { ...i, eintraege: i.eintraege.filter((x) => x.id !== e.id) });
  };

  const eintraege = inhalt?.tag === tag ? inhalt.eintraege : null;
  const nah = relativ(tag, bezug);

  return (
    <div className="app">
      <header>
        <p className={`status ${status}`} role="status">
          {STATUSTEXT[status]}
        </p>
        <div className="tagwahl">
          <button className="rund" onClick={() => setTag(verschiebe(tag, -1))} aria-label="Vorheriger Tag">
            <IconLinks />
          </button>
          <button className="datum" onClick={() => setKalenderOffen(true)} aria-label={`${wochentag(tag)}, ${datumLang(tag)}. Kalender öffnen`}>
            <span className="wochentag">{nah ? `${nah}, ${wochentag(tag)}` : wochentag(tag)}</span>
            <span className="datumzahl">{datumLang(tag)}</span>
          </button>
          <button className="rund" onClick={() => setTag(verschiebe(tag, 1))} aria-label="Nächster Tag">
            <IconRechts />
          </button>
        </div>
      </header>

      <main>
        {eintraege?.length === 0 && (
          <div className="leer">
            <p>{tag === bezug ? 'Wie war dein Tag?' : 'An diesem Tag steht noch nichts.'}</p>
          </div>
        )}
        {eintraege?.map((e) => (
          <EintragKarte key={e.id} eintrag={e} fokus={fokus === e.id} onAendern={aendere} onLoeschen={() => setZuLoeschen(e)} />
        ))}
      </main>

      <nav>
        <button className="knopf" onClick={() => setKalenderOffen(true)}>
          <IconKalender /> Kalender
        </button>
        {tag !== bezug && (
          <button className="knopf" onClick={() => setTag(bezug)}>
            Heute
          </button>
        )}
        <button className="knopf haupt" onClick={legeAn} disabled={!eintraege}>
          <IconPlus /> Neuer Eintrag
        </button>
      </nav>

      {kalenderOffen && (
        <Kalender
          db={db}
          tag={tag}
          heute={bezug}
          vorher={() => autosave.sichere()}
          onWahl={(t) => {
            setTag(t);
            setKalenderOffen(false);
          }}
          onZu={() => setKalenderOffen(false)}
        />
      )}
      {zuLoeschen && (
        <Bestaetigung
          titel="Eintrag löschen?"
          text="Der Eintrag wird endgültig gelöscht und kann nicht zurückgeholt werden."
          ja="Ja, löschen"
          nein="Behalten"
          onJa={() => void loesche()}
          onNein={() => setZuLoeschen(null)}
        />
      )}
    </div>
  );
}
