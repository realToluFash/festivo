/** Counts extended grapheme clusters, as the API's VisibleText does (sc-54292). */
export function visibleLength(text: string): number {
  if (typeof Intl.Segmenter === 'function') {
    let count = 0;

    for (const _ of new Intl.Segmenter().segment(text)) count += 1;

    return count;
  }

  return clusterLength(text);
}

/** UAX #29's common clusters, for a runtime without Intl.Segmenter such as Hermes. */
const CLUSTER =
  /\r\n|\p{Regional_Indicator}{2}|[\u1100-\u115F]+[\u1160-\u11A7]*[\u11A8-\u11FF]*|[^](?:[\p{M}\u200C\u{E0020}-\u{E007F}]|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu;

export function clusterLength(text: string): number {
  return text.match(CLUSTER)?.length ?? 0;
}

/** The text cut to its first `max` visible characters, for a field that stops typing at a limit React Native's maxLength would count in code units. */
export function upToVisible(text: string, max: number): string {
  const clusters =
    typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter().segment(text), (one) => one.segment)
      : (text.match(CLUSTER) ?? []);

  return clusters.length <= max ? text : clusters.slice(0, max).join('');
}

/** The text cut to its first `max` visible characters, never splitting one, with no space left trailing where it was cut (sc-31232). */
export function cutVisible(text: string, max: number): string {
  const cut = upToVisible(text, max);

  return cut === text ? text : cut.trimEnd();
}

/** What a field at a visible limit holds after a keystroke: an insertion inside the text past the limit is refused, as maxLength would, and a paste onto its end or over a selection is cut. */
export function typedWithin(held: string, typed: string, max: number): string {
  if (visibleLength(typed) <= max) return typed;

  return insertedWithin(held, typed) ? held : upToVisible(typed, max);
}

function insertedWithin(held: string, typed: string): boolean {
  if (typed.startsWith(held)) return false;

  const shorter = Math.min(held.length, typed.length);
  let before = 0;

  while (before < shorter && held[before] === typed[before]) before += 1;

  let after = 0;

  while (
    after < shorter - before &&
    held[held.length - 1 - after] === typed[typed.length - 1 - after]
  )
    after += 1;

  return before + after === held.length;
}
