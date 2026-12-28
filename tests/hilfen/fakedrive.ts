import { createHash } from 'node:crypto';

export interface FakeDatei {
  id: string;
  name: string;
  mimeType?: string;
  parents: string[];
  appProperties: Record<string, string>;
  createdTime: string;
  trashed: boolean;
  inhalt: Buffer;
}
export interface Antwort { status: number; body: string | Buffer; type?: string }

/** Verhält sich in den genutzten Teilen wie die Drive-Schnittstelle. Für Daten- und Browsertests. */
export class FakeDrive {
  dateien = new Map<string, FakeDatei>();
  anfragen: string[] = [];
  tokens = new Set(['gut']);
  email = 'test@example.com';
  stoerung: (methode: string, url: string) => Antwort | null = () => null;
  private nr = 0;

  behandle(methode: string, adresse: string, kopf: Record<string, string | undefined>, koerper: Buffer): Antwort {
    this.anfragen.push(`${methode} ${adresse}`);
    const gestoert = this.stoerung(methode, adresse);
    if (gestoert) return gestoert;
    if (!this.tokens.has((kopf.authorization ?? '').replace('Bearer ', ''))) return { status: 401, body: '{}' };
    const url = new URL(adresse);
    const pfad = url.pathname.replace('/upload', '').replace('/drive/v3/', '');
    const json = (x: unknown): Antwort => ({ status: 200, body: JSON.stringify(x), type: 'application/json' });
    if (pfad === 'about') return json({ user: { emailAddress: this.email } });
    const zeige = (d: FakeDatei) => ({
      id: d.id, appProperties: d.appProperties, createdTime: d.createdTime,
      ...(!d.mimeType && { sha256Checksum: createHash('sha256').update(d.inhalt).digest('hex') }),
    });

    if (pfad === 'files' && methode === 'GET') {
      const alle = [...this.dateien.values()].filter((d) => !d.trashed).sort((a, b) => a.createdTime.localeCompare(b.createdTime));
      const ab = Number(url.searchParams.get('pageToken') ?? 0);
      const seite = 3; // klein, damit das Blättern immer mitgeprüft wird
      return json({ files: alle.slice(ab, ab + seite).map(zeige), ...(alle.length > ab + seite && { nextPageToken: String(ab + seite) }) });
    }
    const id = pfad.split('/')[1];
    if (methode === 'GET') {
      const d = this.dateien.get(id);
      return d ? { status: 200, body: d.inhalt } : { status: 404, body: '{}' };
    }
    let angaben: Partial<FakeDatei>;
    let inhalt: Buffer | undefined;
    if (url.searchParams.get('uploadType') === 'multipart') [angaben, inhalt] = zerlege(koerper, kopf['content-type']!);
    else angaben = JSON.parse(koerper.toString());
    let d = this.dateien.get(id);
    if (methode === 'POST') {
      this.nr++;
      d = { id: `f${this.nr}`, name: '', parents: [], appProperties: {}, createdTime: new Date(Date.now() + this.nr).toISOString(), trashed: false, inhalt: Buffer.alloc(0) };
      this.dateien.set(d.id, d);
    }
    if (!d) return { status: 404, body: '{}' };
    // Merkmale werden wie bei Google ergänzt, nicht ersetzt.
    const merkmale = { ...d.appProperties, ...angaben.appProperties };
    Object.assign(d, angaben, { appProperties: merkmale }, inhalt && { inhalt });
    return json(zeige(d));
  }

  fetch: typeof fetch = async (url, init) => {
    const r = new Request(url as string, init);
    const a = this.behandle(r.method, r.url, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
    return new Response(a.body as BodyInit, { status: a.status });
  };

  von = (art: string) => [...this.dateien.values()].filter((d) => !d.trashed && d.appProperties.art === art);
  pfade = () =>
    [...this.dateien.values()].filter((d) => !d.trashed && !d.mimeType).map((d) => {
      const teile = [d.name];
      for (let e = this.dateien.get(d.parents[0]); e; e = this.dateien.get(e.parents[0])) teile.unshift(e.name);
      return teile.join('/');
    }).sort();
}

function zerlege(koerper: Buffer, typ: string): [Partial<FakeDatei>, Buffer] {
  const grenze = `--${/boundary=(.+)$/.exec(typ)![1]}`;
  const k1 = koerper.indexOf('\r\n\r\n') + 4;
  const e1 = koerper.indexOf(`\r\n${grenze}`, k1);
  const k2 = koerper.indexOf('\r\n\r\n', e1) + 4;
  const e2 = koerper.lastIndexOf(`\r\n${grenze}--`);
  return [JSON.parse(koerper.subarray(k1, e1).toString()), Buffer.from(koerper.subarray(k2, e2))];
}
