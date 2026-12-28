/** Kein Passwortfeld: Chrome würde sonst anbieten, die PIN zu speichern, und sie später für jeden ausfüllen. */
export function PinFeld({ name, wert, onWert, fokus }: { name: string; wert: string; onWert: (s: string) => void; fokus?: boolean }) {
  return (
    <input
      className="pinfeld"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={12}
      aria-label={name}
      placeholder={name}
      autoFocus={fokus}
      value={wert}
      onChange={(ev) => onWert(ev.target.value.replace(/\D/g, ''))}
    />
  );
}

export function dauer(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} ${s === 1 ? 'Sekunde' : 'Sekunden'}`;
  const m = Math.ceil(s / 60);
  if (m <= 90) return `${m} ${m === 1 ? 'Minute' : 'Minuten'}`;
  return `${Math.ceil(m / 60)} Stunden`;
}
