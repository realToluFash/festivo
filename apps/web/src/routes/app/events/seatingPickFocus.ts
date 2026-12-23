import type { SeatingChair } from '@soirely/api-client';

export interface CancelledPick {
  guestId: string;
  seat: SeatingChair | null;
}

function find(selector: string): HTMLElement | SVGElement | null {
  return document.querySelector<HTMLElement | SVGElement>(selector);
}

/** A chair out of the keyboard's reach gives way to its table, never to the Seat tab, so a keyboard user keeps their place in the plan (sc-112706). */
export function pickedPlace({ guestId, seat }: CancelledPick): HTMLElement | SVGElement | null {
  const at =
    seat == null
      ? find(`.st-panel [data-party="${guestId}"]`)
      : (find(`[data-chair="${seat.id}:${seat.seat}"]:not([tabindex="-1"])`) ??
        find(
          [
            ...['data-table', 'data-row', 'data-seat'].map(
              (one) => `.st-room [${one}="${seat.id}"]`,
            ),
            `[data-card="${seat.id}"] .st-card-hit`,
            `[data-list-place="${seat.id}"]`,
          ].join(),
        ));

  return at ?? document.getElementById('st-tab-seat');
}
