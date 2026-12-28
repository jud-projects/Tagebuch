import { useEffect, useState } from 'react';
import type { Datenbank } from '../daten/datenbank';
import { datumLang, MONATE, monatsraster, type Tag } from '../lib/datum';
import { Dialog } from './Dialog';
import { IconLinks, IconRechts, IconZu } from './Icons';

interface Props {
  db: Datenbank;
  tag: Tag;
  heute: Tag;
  vorher: () => Promise<unknown>;
  onWahl: (t: Tag) => void;
  onZu: () => void;
}

export function Kalender({ db, tag, heute, vorher, onWahl, onZu }: Props) {
  // Monate fortlaufend gezählt, damit das Blättern über Jahreswechsel einfach bleibt.
  const [nummer, setNummer] = useState(() => Number(tag.slice(0, 4)) * 12 + Number(tag.slice(5, 7)) - 1);
  const [belegt, setBelegt] = useState<Set<Tag>>(new Set());
  const jahr = Math.floor(nummer / 12);
  const monat = (nummer % 12) + 1;
  const diesesJahr = Number(heute.slice(0, 4));
  const erstesJahr = Math.min(diesesJahr - 80, jahr);
  const jahre = Array.from({ length: Math.max(diesesJahr + 1, jahr) - erstesJahr + 1 }, (_, i) => erstesJahr + i).reverse();

  useEffect(() => {
    let aktuell = true;
    void vorher()
      .then(() => db.tageMitEintraegen(`${jahr}-${String(monat).padStart(2, '0')}`))
      .then((s) => aktuell && setBelegt(s));
    return () => {
      aktuell = false;
    };
  }, [db, jahr, monat]);

  return (
    <Dialog titel="Kalender" klasse="kalender" onZu={onZu}>
      <div className="kalenderkopf">
        <h2>Kalender</h2>
        <button className="rund leise" onClick={onZu} aria-label="Kalender schließen">
          <IconZu />
        </button>
      </div>
      <div className="monatswahl">
        <button className="rund" onClick={() => setNummer(nummer - 1)} aria-label="Vorheriger Monat">
          <IconLinks />
        </button>
        <div>
          <select aria-label="Monat" value={monat} onChange={(ev) => setNummer(jahr * 12 + Number(ev.target.value) - 1)}>
            {MONATE.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select aria-label="Jahr" value={jahr} onChange={(ev) => setNummer(Number(ev.target.value) * 12 + monat - 1)}>
            {jahre.map((j) => (
              <option key={j}>{j}</option>
            ))}
          </select>
        </div>
        <button className="rund" onClick={() => setNummer(nummer + 1)} aria-label="Nächster Monat">
          <IconRechts />
        </button>
      </div>
      <table>
        <thead>
          <tr>
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => (
              <th key={w} scope="col">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monatsraster(jahr, monat).map((woche, i) => (
            <tr key={i}>
              {woche.map((t, j) => (
                <td key={j}>
                  {t && (
                    <button
                      className={`tag${t === tag ? ' gewaehlt' : ''}${t === heute ? ' heute' : ''}${belegt.has(t) ? ' belegt' : ''}`}
                      aria-label={`${datumLang(t)}${belegt.has(t) ? ', mit Eintrag' : ''}`}
                      aria-current={t === heute ? 'date' : undefined}
                      onClick={() => onWahl(t)}
                    >
                      {Number(t.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="legende">
        <span className="punkt" /> An diesem Tag gibt es einen Eintrag
      </p>
    </Dialog>
  );
}
