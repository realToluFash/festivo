/** sc-3946's rule for every text Soirely sends, as the API's PlainPunctuation has it: typographic punctuation goes as its plain equivalent, letters never change. */
const PLAIN: readonly [RegExp, string][] = [
  [/[\u2018\u2019\u201A\u201B\u2032\u2039\u203A]/gu, "'"],
  [/[\u201C-\u201F\u2033\u00AB\u00BB]/gu, '"'],
  [/[\u2010-\u2015\u2212]/gu, '-'],
  [/\u2026/gu, '...'],
  [/[\u00A0\u2009\u202F]/gu, ' '],
];

export function plain(value: string): string {
  return PLAIN.reduce((text, [from, to]) => text.replace(from, to), value);
}
