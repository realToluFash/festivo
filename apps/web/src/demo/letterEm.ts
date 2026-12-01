const NARROW = new Set([..."iljtfr.,:;’'/()|!· "]);
const WIDE = new Set([...'mwMW@%']);

/** One letter of Instrument Sans 600, in em: near enough to keep labels apart without a canvas. */
export function letterEm(letter: string): number {
  if (NARROW.has(letter)) return 0.3;
  if (WIDE.has(letter)) return 0.82;
  if (/\d/u.test(letter)) return 0.56;
  if (letter !== letter.toLowerCase()) return 0.64;
  return 0.52;
}
