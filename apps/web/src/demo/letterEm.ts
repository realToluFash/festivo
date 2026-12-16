const NARROW = new Set([..."iljtfr.,:;’'/()|!· "]);
const WIDE = new Set([...'mwMW@%']);
/** Instrument Sans SemiBold's own digit advances (services/render/fonts), proportional figures: a reference that fits its top by a hair in an average digit may not in the font's. */
const DIGITS = [0.68, 0.39, 0.56, 0.58, 0.62, 0.58, 0.62, 0.56, 0.6, 0.62];

/** One letter of Instrument Sans 600, in em: near enough to keep labels apart without a canvas. */
export function letterEm(letter: string): number {
  if (NARROW.has(letter)) return 0.3;
  if (WIDE.has(letter)) return 0.82;
  if (/^\d$/u.test(letter)) return DIGITS[Number(letter)]!;
  if (letter !== letter.toLowerCase()) return 0.64;
  return 0.52;
}
