/** The second a countdown is heard again at, past the one it showed with: the demo's and the web's rule (sc-166073). */
export const HEARD_AGAIN_AT = 5;

/** Whether "Sending in 5…" is said as the countdown moves from `before` to `now`: once, as it passes 5 from above, and never after a Cancel. */
export function heardAgain(before: number, now: number, cancelled: boolean): boolean {
  return !cancelled && before > HEARD_AGAIN_AT && now <= HEARD_AGAIN_AT;
}
