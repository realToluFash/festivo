type Finger = { identifier: unknown };

export interface Fingers {
  touches: readonly Finger[];
  changedTouches: readonly Finger[];
  /** Sent by iOS only, where one event can bring down fingers on two views at once. */
  targetTouches?: readonly Finger[];
}

const idsOf = (fingers: readonly Finger[]) => fingers.map((one) => one.identifier);

/** The fingers on the plan after one came down on it. `touches` alone would count one resting elsewhere, whose lift the plan never hears (sc-203931). */
export function fingersAfterDown(held: readonly unknown[], event: Fingers): unknown[] {
  const own = idsOf(event.targetTouches ?? event.changedTouches);

  return idsOf(event.touches).filter((id) => held.includes(id) || own.includes(id));
}

export function fingersAfterUp(held: readonly unknown[], event: Fingers): unknown[] {
  const gone = idsOf(event.changedTouches);

  return idsOf(event.touches).filter((id) => held.includes(id) && !gone.includes(id));
}
