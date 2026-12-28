import type { Position } from './kameradaten';

const runde = (n: number) => Math.round(n * 1e5) / 1e5;

/** Fragt den Standort einmal ab. Lehnt ab, wenn er gesperrt oder nicht rechtzeitig verfügbar ist. */
export function holeStandort(): Promise<Position> {
  return new Promise((ok, fehler) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => ok({ lat: runde(coords.latitude), lon: runde(coords.longitude) }),
      fehler,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    ),
  );
}
