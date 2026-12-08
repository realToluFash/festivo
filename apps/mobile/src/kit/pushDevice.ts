/** Push on this device: never asked while the system's alert can still appear, allowed, or blocked (sc-113227). */
export type DevicePush = 'notAsked' | 'allowed' | 'blocked';

export function devicePush({
  granted,
  canAskAgain,
  refused,
  offers,
}: {
  granted: boolean;
  canAskAgain: boolean;
  /** Android 13 reports canAskAgain after a first Don't allow, as on a fresh install, so the app keeps the refusal. */
  refused: boolean;
  /** Whether this build asks for push at all. */
  offers: boolean;
}): DevicePush {
  if (granted) return 'allowed';
  if (!canAskAgain || refused) return 'blocked';

  return offers ? 'notAsked' : 'allowed';
}
