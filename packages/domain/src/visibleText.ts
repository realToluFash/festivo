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

/** What a field at a visible limit holds after a keystroke: an insertion past the limit is refused, as maxLength would, and only a paste into an empty field or onto its end is cut. */
export function typedWithin(held: string, typed: string, max: number): string {
  if (visibleLength(typed) <= max) return typed;

  return held === '' || typed.startsWith(held) ? upToVisible(typed, max) : held;
}
