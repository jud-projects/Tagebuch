import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Datenbank } from '../daten/datenbank';
import type { Eintrag } from '../daten/typen';
import { datumLang, wochentag, type Tag } from '../lib/datum';
import { alsBuch, erweitere, fensterUm, naechsterTag, type Fenster, type Lesetag } from '../lib/lesefenster';
import { Bildansicht } from './Bildansicht';
import { Bilderreihe } from './Bilderreihe';
import { Dialog } from './Dialog';
import { IconKalender, IconZu } from './Icons';
import { Kalender } from './Kalender';

/** Stelle im Buch: ein Tag oder Eintrag und sein Abstand zum oberen Rand. */
export interface Lesestelle {
  tag: Tag;
  eintragId?: string;
  oben: number;
}

interface Props {
  db: Datenbank;
  start: Lesestelle;
  heute: Tag;
  ladeAlle: () => Promise<Eintrag[]>;
  sichere: () => Promise<unknown>;
  beiNeuem: (fn: () => void) => () => void;
  onWahl: (e: Eintrag, stelle: Lesestelle) => void;
  onZu: () => void;
}

/** So viele Pixel vor dem Rand wird nachgeladen. */
const VORRAT = 1500;

export function Leseansicht({ db, start, heute, ladeAlle, sichere, beiNeuem, onWahl, onZu }: Props) {
  const seite = useRef<HTMLDivElement>(null);
  const [stand, setStand] = useState<{ buch: Lesetag[]; fenster: Fenster } | null>(null);
  const [kalender, setKalender] = useState<Tag | null>(null);
  const [bild, setBild] = useState<{ eintrag: Eintrag; id: string } | null>(null);
  /** Diese Stelle bleibt oder kommt an ihren Platz, wenn sich der Ausschnitt ändert. */
  const anker = useRef<Lesestelle | null>(start);

  const abstand = (el: Element) => el.getBoundingClientRect().top - seite.current!.getBoundingClientRect().top;

  /** Merkt sich den obersten sichtbaren Eintrag. */
  const merkeAnker = useCallback(() => {
    if (anker.current) return;
    const rand = seite.current!.getBoundingClientRect().top;
    const el = [...seite.current!.querySelectorAll<HTMLElement>('[data-eintrag]')].find((x) => x.getBoundingClientRect().bottom > rand);
    if (el) anker.current = { tag: el.dataset.tag!, eintragId: el.dataset.eintrag, oben: abstand(el) };
  }, []);

  useEffect(() => {
    let aktuell = true;
    const lade = async () => {
      const buch = alsBuch(await ladeAlle());
      if (!aktuell || !seite.current) return;
      merkeAnker();
      setStand({ buch, fenster: fensterUm(naechsterTag(buch, anker.current?.tag ?? start.tag), buch.length) });
    };
    void lade();
    const ab = beiNeuem(() => void lade());
    return () => {
      aktuell = false;
      ab();
    };
    // Nur beim Öffnen und bei neuen Einträgen vom Speicherort.
  }, [beiNeuem]);

  const pruefeRand = useCallback(() => {
    const s = seite.current;
    if (!s?.clientHeight || !stand) return; // hinter der App-Sperre ist nichts zu messen
    const { buch, fenster } = stand;
    const unten = s.scrollHeight - s.clientHeight - s.scrollTop;
    const richtung = s.scrollTop < VORRAT && fenster.von > 0 ? 'frueher' : unten < VORRAT && fenster.bis < buch.length ? 'spaeter' : null;
    if (!richtung) return;
    merkeAnker();
    setStand({ buch, fenster: erweitere(fenster, richtung, buch.length) });
  }, [stand, merkeAnker]);

  useLayoutEffect(() => {
    if (!stand) return;
    const a = anker.current;
    anker.current = null;
    if (a) {
      const s = seite.current!;
      const ziel =
        (a.eintragId && s.querySelector(`[data-eintrag="${a.eintragId}"]`)) ||
        s.querySelector(`section[data-tag="${stand.buch[naechsterTag(stand.buch, a.tag)]?.[0]}"]`);
      if (ziel) {
        // Wurde der Eintrag inzwischen gekürzt, soll trotzdem noch etwas von ihm zu sehen sein.
        const oben = ziel.matches('section') ? 0 : Math.max(a.oben, 140 - ziel.getBoundingClientRect().height);
        s.scrollTop += abstand(ziel) - oben;
      }
    }
    pruefeRand();
  }, [stand, pruefeRand]);

  const springe = (tag: Tag) => {
    setKalender(null);
    if (!stand) return;
    anker.current = { tag, oben: 0 };
    setStand({ buch: stand.buch, fenster: fensterUm(naechsterTag(stand.buch, tag), stand.buch.length) });
  };

  return (
    <Dialog titel="Lesen" klasse="lesen" onZu={onZu}>
      <button className="rund lesezu" onClick={onZu} aria-label="Lesen beenden">
        <IconZu />
      </button>
      <div className="lesebuch" ref={seite} onScroll={pruefeRand} tabIndex={-1}>
        {stand?.buch.length === 0 && <p className="leer">Hier kannst du später dein ganzes Tagebuch am Stück lesen.</p>}
        {stand?.buch.slice(stand.fenster.von, stand.fenster.bis).map(([tag, eintraege]) => (
          <section key={tag} data-tag={tag} aria-label={`${wochentag(tag)}, ${datumLang(tag)}`}>
            <h2>
              <button onClick={() => setKalender(tag)} aria-label={`${wochentag(tag)}, ${datumLang(tag)}. Zu einem anderen Tag springen`}>
                <span>
                  <small>{wochentag(tag)}</small>
                  {datumLang(tag)}
                </span>
                <IconKalender />
              </button>
            </h2>
            {eintraege.map((e) => (
              <article key={e.id} data-eintrag={e.id} data-tag={tag}>
                <button
                  className="lesetext"
                  title="Zum Bearbeiten öffnen"
                  onClick={(ev) => onWahl(e, { tag, eintragId: e.id, oben: abstand(ev.currentTarget.parentElement!) })}
                >
                  <small>
                    {e.uhrzeit}
                    {e.fassungVon && ' · Zweite Fassung'}
                  </small>
                  {e.text.trim()}
                </button>
                {!!e.bilder?.length && <Bilderreihe db={db} bilder={e.bilder} onOeffnen={(id) => setBild({ eintrag: e, id })} />}
              </article>
            ))}
          </section>
        ))}
      </div>
      {kalender && <Kalender db={db} tag={kalender} heute={heute} vorher={sichere} onWahl={springe} onZu={() => setKalender(null)} />}
      {bild && (
        <Bildansicht db={db} bilder={bild.eintrag.bilder!} bildId={bild.id} onWechsel={(id) => setBild({ ...bild, id })} onZu={() => setBild(null)} />
      )}
    </Dialog>
  );
}
