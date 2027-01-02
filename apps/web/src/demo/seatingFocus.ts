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

let placed: Element | null = null;

/** Whether the product, not the person, put focus on this item last, so the view owes it a pan once a key press shows its ring (sc-115743). */
export function takePlaced(target: Element): boolean {
  const was = placed === target;

  placed = null;
  return was;
}

function place(at: HTMLElement | SVGElement | null | undefined) {
  placed = at ?? null;
  at?.focus();
}

function onPlan(table: string, chair?: number): HTMLElement | SVGElement | null {
  return (
    (chair == null
      ? null
      : document.querySelector<HTMLElement | SVGElement>(`[data-chair="${table}:${chair}"]`)) ??
    document.querySelector<HTMLElement | SVGElement>(
      `[data-item="${table}"], .st-table [data-table="${table}"]`,
    )
  );
}

/** Cancel on a pick lands on the guest it named, where they are now: a seated guest's chair, or their table when the chair is not drawn; the Seat tab only for a guest without a seat whose name is not shown (sc-112706). */
export function focusPicked(who: PickedAt | null) {
  window.setTimeout(() => {
    const at =
      who == null
        ? null
        : 'party' in who
          ? document.querySelector<HTMLElement>(`.st-panel [data-party="${who.party}"]`)
          : onPlan(who.table, who.chair);

    place(at ?? document.getElementById('st-tab-seat'));
  }, 0);
}

/** Cancel on the Floor plan's short-party and swap choices goes back to the table, or the chair the swap named (sc-5030). */
export function focusChoice(table: string, chair?: number) {
  window.setTimeout(() => place(onPlan(table, chair)), 0);
}

/** Closing Add to the room's menu or its name step lands back on the button that opened it (sc-224520). */
export function focusRoomAdd() {
  document.querySelector<HTMLElement>('.rf-add-pill')?.focus();
}
