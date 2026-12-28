import { datumLang, tagVon, uhrzeitVon, wochentag } from '../lib/datum';
import { aufnahmeort, aufnahmezeit } from '../lib/unterschrift';
import { bildpfad, nachTagen } from './format';
import { istLeer, sortiert, type Eintrag } from './typen';

/**
 * Das ganze Tagebuch als einfache Textdatei, lesbar ohne diese App.
 * Kennzeichen am Anfang und Windows-Zeilenenden, damit auch alte Programme Umlaute und Absätze richtig zeigen.
 */
export function alsKlartext(alle: Eintrag[], jetzt = new Date()): string {
  const eintraege = alle.filter((e) => !e.geloescht && !istLeer(e));
  const zeilen = [
    'MEIN TAGEBUCH',
    '',
    `Stand: ${datumLang(tagVon(jetzt))}, ${uhrzeitVon(jetzt)} Uhr. Einträge: ${eintraege.length}`,
    'Diese Datei ist eine Kopie zum Lesen. Änderungen hier kommen nicht ins Tagebuch.',
    '',
  ];
  const tage = [...nachTagen(eintraege)].sort(([a], [b]) => a.localeCompare(b));
  for (const [tag, liste] of tage) {
    const titel = `${wochentag(tag)}, ${datumLang(tag)}`;
    zeilen.push('', titel, '='.repeat(titel.length), '');
    for (const e of sortiert(liste)) {
      zeilen.push(`${e.uhrzeit} Uhr${e.fassungVon ? ' (zweite Fassung)' : ''}`);
      if (e.text.trim()) zeilen.push(...e.text.trim().split(/\r?\n/));
      for (const b of e.bilder ?? []) {
        zeilen.push(`[Bild: ${[aufnahmeort(b), aufnahmezeit(b), bildpfad(b.id)].filter(Boolean).join(' | ')}]`);
      }
      zeilen.push('');
    }
  }
  return `\uFEFF${zeilen.join('\r\n')}\r\n`;
}
