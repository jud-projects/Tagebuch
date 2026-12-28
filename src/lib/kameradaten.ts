export interface Position {
  lat: number;
  lon: number;
}

export interface Kameradaten {
  /** Ortszeit am Aufnahmeort, "JJJJ-MM-TTTHH:MM". Kameras speichern meist keine Zeitzone. */
  aufgenommen?: string;
  position?: Position;
}

/** Liest Aufnahmezeit und Aufnahmeort aus den Exif-Daten eines JPEG. Kaputte Angaben werden übergangen. */
export function liesKameradaten(daten: ArrayBuffer): Kameradaten {
  try {
    const exif = findeExif(new DataView(daten));
    return exif ? liesExif(exif) : {};
  } catch {
    return {}; // z. B. Verweise über das Dateiende hinaus
  }
}

function findeExif(d: DataView): DataView | null {
  if (d.getUint16(0) !== 0xffd8) return null;
  for (let p = 2; p + 10 < d.byteLength; ) {
    if (d.getUint8(p) !== 0xff) return null;
    const marke = d.getUint8(p + 1);
    if (marke === 0xda) return null; // ab hier folgen nur noch Bilddaten
    const laenge = d.getUint16(p + 2);
    if (marke === 0xe1 && d.getUint32(p + 4) === 0x45786966) {
      const start = p + 10;
      return new DataView(d.buffer, d.byteOffset + start, Math.min(laenge - 8, d.byteLength - start));
    }
    p += 2 + laenge;
  }
  return null;
}

function liesExif(d: DataView): Kameradaten {
  const klein = d.getUint16(0) === 0x4949;
  const u16 = (p: number) => d.getUint16(p, klein);
  const u32 = (p: number) => d.getUint32(p, klein);

  /** Verzeichnis als Zuordnung von Kennung zu Position des Feldes. */
  const verzeichnis = (p: number) => {
    const felder = new Map<number, number>();
    for (let i = 0, n = u16(p); i < n; i++) felder.set(u16(p + 2 + i * 12), p + 2 + i * 12);
    return felder;
  };
  const text = (feld?: number) => {
    if (feld === undefined) return '';
    const n = u32(feld + 4);
    const p = n > 4 ? u32(feld + 8) : feld + 8;
    let s = '';
    for (let i = 0; i < n && d.getUint8(p + i); i++) s += String.fromCharCode(d.getUint8(p + i));
    return s;
  };
  const grad = (feld?: number) => {
    if (feld === undefined || u32(feld + 4) !== 3) return NaN;
    const p = u32(feld + 8);
    const teil = (i: number) => {
      const nenner = u32(p + i * 8 + 4);
      return nenner ? u32(p + i * 8) / nenner : i === 0 ? NaN : 0;
    };
    return teil(0) + teil(1) / 60 + teil(2) / 3600;
  };

  const ergebnis: Kameradaten = {};
  const haupt = verzeichnis(u32(4));

  const exifZeiger = haupt.get(0x8769);
  if (exifZeiger !== undefined) {
    const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(text(verzeichnis(u32(exifZeiger + 8)).get(0x9003)));
    if (m) {
      const [, j, mo, t, h, mi] = m;
      const wann = `${j}-${mo}-${t}T${h}:${mi}`;
      if (Number(j) > 1800 && new Date(`${wann}Z`).toJSON()?.startsWith(wann)) ergebnis.aufgenommen = wann;
    }
  }

  const gpsZeiger = haupt.get(0x8825);
  if (gpsZeiger !== undefined) {
    const gps = verzeichnis(u32(gpsZeiger + 8));
    const lat = grad(gps.get(2)) * (text(gps.get(1)) === 'S' ? -1 : 1);
    const lon = grad(gps.get(4)) * (text(gps.get(3)) === 'W' ? -1 : 1);
    const gueltig = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0);
    if (gueltig) ergebnis.position = { lat: runde(lat), lon: runde(lon) };
  }
  return ergebnis;
}

const runde = (n: number) => Math.round(n * 1e5) / 1e5;
