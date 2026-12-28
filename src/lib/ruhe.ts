/** Während eines Diktats darf nichts von außen in den Text hineingeschrieben werden. */
let laufend = 0;
export const diktiertGerade = (): boolean => laufend > 0;
export function belege(): () => void {
  laufend++;
  return () => void laufend--;
}
