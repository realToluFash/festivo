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
