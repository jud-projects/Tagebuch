type Grad = [number, number, number, string];
interface Angaben {
  ausrichtung?: number;
  zeit?: string;
  lat?: Grad;
  lon?: Grad;
  klein?: boolean;
}

/** Setzt erfundene Exif-Daten in ein JPEG ein. */
export function mitKameradaten(jpeg: Buffer, a: Angaben): Buffer {
  const u16 = (n: number) => { const b = Buffer.alloc(2); a.klein ? b.writeUInt16LE(n) : b.writeUInt16BE(n); return b; };
  const u32 = (n: number) => { const b = Buffer.alloc(4); a.klein ? b.writeUInt32LE(n) : b.writeUInt32BE(n); return b; };
  const text = (s: string) => Buffer.from(`${s}\0`, 'latin1');
  const kurz = (b: Buffer) => Buffer.concat([b, Buffer.alloc(4 - b.length)]);
  const feld = (kennung: number, art: number, anzahl: number, wert: Buffer) => Buffer.concat([u16(kennung), u16(art), u32(anzahl), wert]);
  const verzeichnis = (felder: Buffer[]) => Buffer.concat([u16(felder.length), ...felder, u32(0)]);
  const grad = (g: Grad) => Buffer.concat([g[0], g[1], g[2] * 100].flatMap((n, i) => [u32(Math.round(n)), u32(i === 2 ? 100 : 1)]));
  const laenge = (n: number) => 6 + n * 12;

  const anzahl = [a.ausrichtung, a.zeit, a.lat].filter((x) => x !== undefined).length;
  let ende = 8 + laenge(anzahl);
  const haupt: Buffer[] = [];
  const anhang: Buffer[] = [];
  if (a.ausrichtung !== undefined) haupt.push(feld(0x0112, 3, 1, kurz(u16(a.ausrichtung))));
  if (a.zeit !== undefined) {
    haupt.push(feld(0x8769, 4, 1, u32(ende)));
    const zeit = text(a.zeit);
    anhang.push(verzeichnis([feld(0x9003, 2, zeit.length, u32(ende + laenge(1)))]), zeit);
    ende += laenge(1) + zeit.length;
  }
  if (a.lat && a.lon) {
    haupt.push(feld(0x8825, 4, 1, u32(ende)));
    const daten = ende + laenge(4);
    anhang.push(
      verzeichnis([
        feld(1, 2, 2, kurz(text(a.lat[3]))), feld(2, 5, 3, u32(daten)),
        feld(3, 2, 2, kurz(text(a.lon[3]))), feld(4, 5, 3, u32(daten + 24)),
      ]),
      grad(a.lat), grad(a.lon),
    );
  }
  const exif = Buffer.concat([
    Buffer.from('Exif\0\0', 'latin1'), Buffer.from(a.klein ? 'II' : 'MM'), u16(42), u32(8), verzeichnis(haupt), ...anhang,
  ]);
  const kopf = Buffer.alloc(2);
  kopf.writeUInt16BE(exif.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from('ffe1', 'hex'), kopf, exif, jpeg.subarray(2)]);
}
