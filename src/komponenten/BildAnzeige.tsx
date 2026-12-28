import { useEffect, useState } from 'react';
import type { Datenbank } from '../daten/datenbank';

interface Props {
  db: Datenbank;
  id: string;
  art: 'daten' | 'vorschau';
  text: string;
}

export function BildAnzeige({ db, id, art, text }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [fehlt, setFehlt] = useState(false);

  useEffect(() => {
    let aktuell = true;
    let eigene: string | undefined;
    setUrl(null);
    setFehlt(false);
    db.holeBild(id).then(
      (b) => {
        if (!aktuell) return;
        if (!b) return setFehlt(true);
        eigene = URL.createObjectURL(b[art]);
        setUrl(eigene);
      },
      () => aktuell && setFehlt(true),
    );
    return () => {
      aktuell = false;
      if (eigene) URL.revokeObjectURL(eigene);
    };
  }, [db, id, art]);

  if (fehlt) return <span className="bildfehlt">Bild fehlt auf diesem Gerät</span>;
  return url ? <img src={url} alt={text} /> : null;
}
