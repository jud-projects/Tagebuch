import type { Datenbank } from '../daten/datenbank';
import type { BildVerweis } from '../daten/typen';
import { aufnahmeort, aufnahmetag } from '../lib/unterschrift';
import { BildAnzeige } from './BildAnzeige';

export function Bilderreihe({ db, bilder, onOeffnen }: { db: Datenbank; bilder: BildVerweis[]; onOeffnen: (id: string) => void }) {
  return (
    <div className="bilder">
      {bilder.map((b, i) => (
        <figure key={b.id}>
          <button onClick={() => onOeffnen(b.id)} aria-label={`Bild ${i + 1} von ${bilder.length} öffnen`}>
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
  );
}
