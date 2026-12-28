import type { Datenbank } from './datenbank';
import { istLeer, type Eintrag } from './typen';

export type Speicherstatus = 'gespeichert' | 'speichert' | 'fehler';

const PRAEFIX = 'tagebuch.entwurf.';
const WARTEZEIT = 400;
const NEUER_VERSUCH = 3000;

/**
 * Sichert jede Änderung sofort als Entwurf (synchron, übersteht auch ein abruptes
 * Schließen der App) und kurz danach in der Datenbank.
 */
export class Autosave {
  private offen = new Map<string, Eintrag>();
  private bekannt = new Set<string>();
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private lauf: Promise<void> = Promise.resolve();
  private zuhoerer = new Set<() => void>();
  status: Speicherstatus = 'gespeichert';

  constructor(
    private db: Datenbank,
    private entwuerfe: Storage,
    private nachSpeichern: (tag: string) => void = () => {},
  ) {}

  /** Einträge, die bereits in der Datenbank stehen. */
  kenne(eintraege: Eintrag[]): void {
    for (const e of eintraege) this.bekannt.add(e.id);
  }

  kennt(id: string): boolean {
    return this.bekannt.has(id);
  }

  /** Neuester Stand eines Eintrags, auch wenn er noch nicht in der Datenbank steht. */
  async stand(id: string): Promise<Eintrag | undefined> {
    return this.offen.get(id) ?? (await this.db.hole(id));
  }

  aendere(e: Eintrag): void {
    // Ein neuer Eintrag ohne Inhalt soll keine Spuren hinterlassen.
    if (istLeer(e) && !this.bekannt.has(e.id)) {
      this.vergiss(e.id);
      if (!this.offen.size) this.setze('gespeichert');
      return;
    }
    this.offen.set(e.id, e);
    try {
      this.entwuerfe.setItem(PRAEFIX + e.id, JSON.stringify(e));
    } catch {
      // Entwurfsspeicher voll oder gesperrt: Die Datenbank bleibt der maßgebliche Weg.
    }
    this.setze('speichert');
    this.plane(WARTEZEIT);
  }

  /** Schreibt alles Offene sofort. Meldet false, wenn etwas nicht gespeichert werden konnte. */
  async sichere(): Promise<boolean> {
    clearTimeout(this.uhr);
    this.lauf = this.lauf.then(() => this.schreibe());
    await this.lauf;
    return this.offen.size === 0;
  }

  async loesche(e: Eintrag): Promise<void> {
    await this.lauf;
    await this.db.loesche(this.offen.get(e.id) ?? e);
    this.vergiss(e.id);
    if (!this.offen.size) this.setze('gespeichert');
    this.nachSpeichern(e.tag);
  }

  /** Holt nach einem Absturz oder abrupten Schließen zurück, was noch nicht in der Datenbank steht. */
  async stelleEntwuerfeWiederHer(): Promise<number> {
    const schluessel = Array.from({ length: this.entwuerfe.length }, (_, i) => this.entwuerfe.key(i));
    let anzahl = 0;
    for (const k of schluessel) {
      if (!k?.startsWith(PRAEFIX)) continue;
      const roh = this.entwuerfe.getItem(k);
      let e: Eintrag;
      try {
        e = JSON.parse(roh ?? '');
      } catch {
        continue;
      }
      if (await this.db.speichere(e)) anzahl++;
      if (this.entwuerfe.getItem(k) === roh) this.entwuerfe.removeItem(k);
    }
    return anzahl;
  }

  beobachte = (fn: () => void): (() => void) => {
    this.zuhoerer.add(fn);
    return () => this.zuhoerer.delete(fn);
  };

  private async schreibe(): Promise<void> {
    for (const e of [...this.offen.values()]) {
      if (!this.offen.has(e.id)) continue;
      try {
        this.bekannt.add(e.id);
        await this.db.speichere(e);
      } catch {
        this.setze('fehler');
        this.plane(NEUER_VERSUCH);
        return;
      }
      // Wurde währenddessen weitergeschrieben, bleibt der neuere Stand offen.
      if (this.offen.get(e.id) === e) this.vergiss(e.id);
      this.nachSpeichern(e.tag);
    }
    if (!this.offen.size) this.setze('gespeichert');
  }

  private vergiss(id: string): void {
    this.offen.delete(id);
    try {
      this.entwuerfe.removeItem(PRAEFIX + id);
    } catch {
      // siehe oben
    }
  }

  private plane(ms: number): void {
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => void this.sichere(), ms);
  }

  private setze(s: Speicherstatus): void {
    if (this.status === s) return;
    this.status = s;
    this.zuhoerer.forEach((fn) => fn());
  }
}
