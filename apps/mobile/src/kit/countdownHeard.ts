/** The second a countdown is heard again at, past the one it showed with: the demo's and the web's rule (sc-166073). */
export const HEARD_AGAIN_AT = 5;

/** Whether the countdown, at each reading it reaches, says "Sending in 5…": only on reaching 5 from a reading above it, never while a Cancel is out, and after a refused Cancel only as if it had first shown at the second it carries on at (sc-166073). */
export function countdownHeard(first: number): (now: number, cancelOut: boolean) => boolean {
  let from = first;
  let held = false;

  return (now, cancelOut) => {
    if (cancelOut) {
      held = true;

      return false;
    }
    const heard = !held && from > HEARD_AGAIN_AT && now === HEARD_AGAIN_AT;
    held = false;
    from = now;

    return heard;
  };
}

/** The second a counting list row's label carries (sc-172032): the one it shows while TalkBack's focus is elsewhere or a new countdown starts, then kept while focus is on it, and moved once to 5 unless its conversation, open beside the list, says 5 itself. */
export function rowHeard(
  said: number | null,
  shown: number,
  held: boolean,
  beside: boolean,
): number {
  if (!held || said == null || said < shown) return shown;
  if (!beside && said > HEARD_AGAIN_AT && shown <= HEARD_AGAIN_AT) return shown;

  return said;
}
