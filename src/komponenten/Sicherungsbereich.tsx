import { useEffect, useRef, useState } from 'react';
import { erzeugeVorschau } from '../daten/bilder';
import type { Datenbank } from '../daten/datenbank';
import { planeEinspielen } from '../daten/einspielen';
import { ZuNeu } from '../daten/format';
import { erstelleSicherung, oeffneSicherung, spieleEin, type Einspielergebnis, type Sicherung } from '../daten/sicherung';
import type { Eintrag } from '../daten/typen';
import { datumLang } from '../lib/datum';
import { Dialog } from './Dialog';

interface Props {
  db: Datenbank;
  vorher: () => Promise<unknown>;
  onEingespielt: () => void;
}

const zahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;
const eintraegeText = (n: number) => zahl(n, 'Eintrag', 'Einträge');
const bilderText = (n: number) => zahl(n, 'Bild', 'Bilder');

type Schritt =
  | { art: 'arbeit'; text: string }
  | { art: 'gesichert'; url: string; name: string; text: string }
  | { art: 'frage'; sicherung: Sicherung; lokal: Eintrag[] }
  | { art: 'fertig'; text: string[] }
  | { art: 'fehler'; text: string };

export function Sicherungsbereich({ db, vorher, onEingespielt }: Props) {
  const [schritt, setSchritt] = useState<Schritt | null>(null);
  const [holen, setHolen] = useState(false);
  const eingabe = useRef<HTMLInputElement>(null);
  const url = schritt?.art === 'gesichert' ? schritt.url : null;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const sichere = async () => {
    setSchritt({ art: 'arbeit', text: 'Die Sicherung wird erstellt …' });
    try {
      await vorher();
      const s = await erstelleSicherung(db, (i, n) => setSchritt({ art: 'arbeit', text: `Bild ${i + 1} von ${n} wird gesichert …` }));
      const adresse = URL.createObjectURL(s.datei);
      const fehlt = s.fehlend ? ` ${bilderText(s.fehlend)} fehlen auf diesem Gerät und sind nicht enthalten.` : '';
      setSchritt({ art: 'gesichert', url: adresse, name: s.name, text: `${eintraegeText(s.eintraege)} und ${bilderText(s.bilder)}.${fehlt}` });
      speichere(adresse, s.name);
    } catch {
      setSchritt({ art: 'fehler', text: 'Die Sicherung konnte nicht erstellt werden. Vielleicht ist der Speicher des Geräts voll. Dein Tagebuch ist unverändert.' });
    }
  };

  const oeffne = async (datei: File) => {
    setHolen(false);
    setSchritt({ art: 'arbeit', text: 'Die Sicherung wird geprüft …' });
    try {
      await vorher();
      setSchritt({ art: 'frage', sicherung: await oeffneSicherung(datei), lokal: await db.alleMitGeloeschten() });
    } catch (fehler) {
      setSchritt({
        art: 'fehler',
        text:
          fehler instanceof ZuNeu
            ? 'Diese Sicherung stammt aus einer neueren Version des Tagebuchs. Bitte schließe die App, öffne sie neu und versuche es noch einmal.'
            : 'Diese Datei ist keine Tagebuch-Sicherung oder sie ist beschädigt. Dein Tagebuch ist unverändert.',
      });
    }
  };

  const spiele = async (sicherung: Sicherung) => {
    setSchritt({ art: 'arbeit', text: 'Die Sicherung wird eingelesen …' });
    try {
      const e = await spieleEin(db, sicherung, holen, erzeugeVorschau, (i, n) =>
        setSchritt({ art: 'arbeit', text: `Bild ${i + 1} von ${n} wird eingelesen …` }),
      );
      setSchritt({ art: 'fertig', text: bericht(e, sicherung.unlesbar, holen) });
    } catch {
      setSchritt({ art: 'fehler', text: 'Das Einlesen wurde unterbrochen, vielleicht ist der Speicher des Geräts voll. Es ist nichts verloren gegangen, du kannst es noch einmal versuchen.' });
    } finally {
      await sicherung.schliesse().catch(() => {});
      onEingespielt();
    }
  };

  const zu = () => {
    if (schritt?.art === 'arbeit') return; // nicht mittendrin schließen
    if (schritt?.art === 'frage') void schritt.sicherung.schliesse().catch(() => {});
    setSchritt(null);
  };

  return (
    <section>
      <h3>Sicherung</h3>
      <p>
        Eine Sicherung enthält alle Einträge und Bilder in einer Datei, dazu eine Textdatei, die sich auch ohne diese App lesen
        lässt. Bewahre sie an einem sicheren Ort auf: Wer die Datei hat, kann alles lesen.
      </p>
      <button className="knopf" onClick={() => void sichere()}>
        Sicherung erstellen
      </button>
      <button className="knopf" onClick={() => eingabe.current!.click()}>
        Sicherung einlesen
      </button>
      <input
        ref={eingabe}
        type="file"
        hidden
        data-testid="sicherung"
        accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
        onChange={(ev) => {
          const datei = ev.target.files?.[0];
          ev.target.value = '';
          if (datei) void oeffne(datei);
        }}
      />
      {schritt && (
        <Dialog titel="Sicherung" onZu={zu}>
          {schritt.art === 'arbeit' && (
            <>
              <h2>Einen Moment …</h2>
              <p role="status">{schritt.text}</p>
              <p>Bitte lass die App so lange offen.</p>
            </>
          )}
          {schritt.art === 'gesichert' && (
            <>
              <h2>Sicherung erstellt</h2>
              <p>{schritt.text}</p>
              <p>
                Die Datei <strong>{schritt.name}</strong> wird bei deinen Downloads gespeichert. Kopiere sie am besten auch auf ein
                anderes Gerät.
              </p>
              <button className="knopf" onClick={() => speichere(schritt.url, schritt.name)}>
                Noch einmal speichern
              </button>
            </>
          )}
          {schritt.art === 'frage' && <Frage {...schritt} holen={holen} onHolen={setHolen} onJa={() => void spiele(schritt.sicherung)} onNein={zu} />}
          {schritt.art === 'fertig' && (
            <>
              <h2>Sicherung eingelesen</h2>
              {schritt.text.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </>
          )}
          {schritt.art === 'fehler' && (
            <>
              <h2>Das hat nicht geklappt</h2>
              <p role="alert">{schritt.text}</p>
            </>
          )}
          {schritt.art !== 'arbeit' && schritt.art !== 'frage' && (
            <button className="knopf haupt" onClick={zu}>
              Fertig
            </button>
          )}
        </Dialog>
      )}
    </section>
  );
}

function Frage(p: { sicherung: Sicherung; lokal: Eintrag[]; holen: boolean; onHolen: (b: boolean) => void; onJa: () => void; onNein: () => void }) {
  const plan = planeEinspielen(p.lokal, p.sicherung.eintraege, p.holen);
  const tage = p.sicherung.eintraege.filter((e) => !e.geloescht).map((e) => e.tag).sort();
  return (
    <>
      <h2>Sicherung einlesen?</h2>
      <p>
        Sie enthält {eintraegeText(tage.length)}
        {tage.length > 0 && ` vom ${[...new Set([tage[0], tage.at(-1)!])].map(datumLang).join(' bis ')}`}. Davon{' '}
        {plan.neu === 1 ? 'ist 1 neu' : plan.neu ? `sind ${plan.neu} neu` : 'ist keiner neu'}.
      </p>
      <p>Dein jetziges Tagebuch bleibt erhalten. Die Sicherung wird nur ergänzt.</p>
      {plan.geloescht > 0 && (
        <label className="wahl">
          <input type="checkbox" checked={p.holen} onChange={(ev) => p.onHolen(ev.target.checked)} />
          {plan.geloescht === 1 ? 'Einen Eintrag zurückholen, den du gelöscht hast' : `${plan.geloescht} Einträge zurückholen, die du gelöscht hast`}
        </label>
      )}
      <div className="dialogknoepfe">
        <button className="knopf" onClick={p.onNein}>
          Abbrechen
        </button>
        <button className="knopf haupt" onClick={p.onJa}>
          Einlesen
        </button>
      </div>
    </>
  );
}

function bericht(e: Einspielergebnis, unlesbar: number, holen: boolean): string[] {
  const da = e.neu + e.aktualisiert + (holen ? e.geloescht : 0);
  return [
    da ? `${eintraegeText(da)} und ${bilderText(e.bilder)} übernommen.` : e.bilder ? `${bilderText(e.bilder)} ergänzt.` : 'Es war schon alles vorhanden.',
    e.fassungen ? `${eintraegeText(e.fassungen)} gab es in zwei verschiedenen Fassungen. Beide sind da und mit einem Hinweis markiert.` : '',
    e.fehlendeBilder ? `${bilderText(e.fehlendeBilder)} fehlten in der Sicherung oder waren beschädigt.` : '',
    unlesbar ? `${eintraegeText(unlesbar)} in der Sicherung konnten nicht gelesen werden.` : '',
  ].filter(Boolean);
}

function speichere(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}
