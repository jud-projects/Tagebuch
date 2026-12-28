import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Autosave } from './daten/autosave';
import type { Datenbank } from './daten/datenbank';
import { bereiteBildVor } from './daten/bilder';
import { geaendert, istLeer, neuerEintrag, sortiert, type BildVerweis, type Eintrag } from './daten/typen';
import { Bildansicht } from './komponenten/Bildansicht';
import { Bestaetigung } from './komponenten/Bestaetigung';
import { EintragKarte } from './komponenten/EintragKarte';
import { IconKalender, IconLinks, IconPlus, IconRechts, IconRegler, IconSuche } from './komponenten/Icons';
import { Einstellungsseite } from './komponenten/Einstellungsseite';
import { Kalender } from './komponenten/Kalender';
import { Suche } from './komponenten/Suche';
import { ladeEinstellungen, speichereEinstellungen } from './lib/einstellungen';
import { datumLang, heute, relativ, verschiebe, wochentag, type Tag } from './lib/datum';
import type { Position } from './lib/kameradaten';
import { ortsname } from './lib/orte';
import { LEERE_SUCHE } from './lib/suche';

const STATUSTEXT = {
  gespeichert: 'Auf diesem Gerät gespeichert',
  speichert: 'Wird gespeichert …',
  fehler: 'Noch nicht gespeichert, bitte App offen lassen',
};

type Inhalt = { tag: Tag; eintraege: Eintrag[] } | null;

interface Props {
  db: Datenbank;
  autosave: Autosave;
  kanal: BroadcastChannel;
}

export function App({ db, autosave, kanal }: Props) {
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
  const [anfrage, setAnfrage] = useState(LEERE_SUCHE);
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
        const neueLeere = bisher.filter((b) => istLeer(b) && !autosave.kennt(b.id));
        return { tag: t, eintraege: sortiert([...zusammen, ...neueLeere]) };
      });
    },
    [autosave, db, setInhalt],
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

  const gehe = (ziel: Tag, eintragId: string | null = null) => {
    setFokus(null);
    setGesucht(eintragId);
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
          <p className={`status ${status}`} role="status" aria-label="Speicherstatus">
            {STATUSTEXT[status]}
          </p>
          <button className="rund leise" onClick={() => setEinstellungenOffen(true)} aria-label="Einstellungen">
            <IconRegler />
          </button>
        </div>
        <div className="tagwahl">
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
        {tag !== bezug && (
          <button className="heute" onClick={() => gehe(bezug)}>
            Zurück zu heute
          </button>
        )}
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
            onAendern={(neu) => aendere(e.id, neu)}
            onBild={(datei, eben, standort) => fuegeBildHinzu(e, datei, eben, standort)}
            onBildOeffnen={(bildId) => setOffenesBild({ eintragId: e.id, bildId })}
            onLoeschen={() => setZuLoeschen(e)}
          />
        ))}
      </main>

      <nav>
        <button className="knopf" onClick={() => setKalenderOffen(true)}>
          <IconKalender /> Kalender
        </button>
        <button className="knopf" onClick={() => setSucheOffen(true)}>
          <IconSuche /> Suche
        </button>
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
      {sucheOffen && (
        <Suche
          anfrage={anfrage}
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
      {einstellungenOffen && (
        <Einstellungsseite
          werte={einstellungen}
          onAendern={(neu) => {
            setEinstellungen(neu);
            speichereEinstellungen(neu);
          }}
          onZu={() => setEinstellungenOffen(false)}
        />
      )}
      {zuLoeschen && (
        <Bestaetigung
          titel="Eintrag löschen?"
          text={`Der Eintrag wird ${zuLoeschen.bilder?.length ? 'mit seinen Bildern ' : ''}endgültig gelöscht und kann nicht zurückgeholt werden.`}
          ja="Ja, löschen"
          nein="Behalten"
          onJa={() => void loesche()}
          onNein={() => setZuLoeschen(null)}
        />
      )}
    </div>
  );
}
