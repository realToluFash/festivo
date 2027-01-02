import type { AreaKey } from '../events/EventsSample.ts';

export type Leave = (go: () => void) => void;

/** Seating draws the Guests screen too: there a press on Guests leaves it, so only the area its host has open goes through unasked. */
export const areaPress =
  (openArea: AreaKey, onArea: (area: AreaKey) => void, leave: Leave) => (area: AreaKey) =>
    area === 'guests' && openArea === 'guests' ? onArea(area) : leave(() => onArea(area));
