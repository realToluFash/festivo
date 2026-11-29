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
