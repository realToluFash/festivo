export const TURNED_MS = 600;

export interface Cut {
  from: number;
  at: number;
}

const isFresh = (cut: Cut | null, now: number): cut is Cut =>
  cut != null && now - cut.at < TURNED_MS;

/** A turn may cut the place more than once: the first is from where it was left. */
export const cutFrom = (offset: number, cut: Cut | null, now: number): Cut =>
  isFresh(cut, now) ? cut : { from: offset, at: now };

/** iOS cuts the place to fit a turned window, and says so before the page knows that it was turned. */
export const placeLeft = (offset: number, cut: Cut | null, now: number): number =>
  isFresh(cut, now) ? cut.from : offset;
