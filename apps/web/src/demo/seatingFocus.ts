import { SW } from './seating.ts';

/** After an act in the List, focus lands on the message's Undo, or on the message itself when it refuses; an open question keeps its own focus (sc-108939). */
export function focusUndo() {
  window.setTimeout(() => {
    if (document.querySelector('.st-pop') != null) return;
    (
      document.querySelector<HTMLElement>('.st-bar [data-act="undo"]') ??
      document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')
    )?.focus();
  }, 0);
}

/** Safari does not focus a button on click, so Esc looks up the Move everyone to… that opened the chooser rather than trusting the element that had focus (sc-109521). */
export function moveAllOpener(from?: 'list'): HTMLElement | undefined {
  const scope = document.querySelector(from === 'list' ? '.st-table .is-acts' : '.st-panel');

  return [...(scope?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (one) => one.textContent === SW.moveAll,
  );
}

export type PickedAt = { table: string; chair: number } | { party: string };

/** Cancel on a pick lands on the guest it named, where they are now, and on the Seat tab when they are not shown (sc-112706). */
export function focusPicked(who: PickedAt | null) {
  window.setTimeout(() => {
    const at =
      who == null
        ? undefined
        : 'party' in who
          ? [...document.querySelectorAll<HTMLElement>('.st-panel [data-party]')].find(
              (one) => one.dataset.party === who.party,
            )
          : [...document.querySelectorAll<HTMLElement | SVGElement>('[data-chair]')].find(
              (one) => one.dataset.chair === `${who.table}:${who.chair}`,
            );

    (at ?? document.getElementById('st-tab-seat'))?.focus();
  }, 0);
}
