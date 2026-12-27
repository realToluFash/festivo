const ANSWERED = 'soirely.pushAnswered';
/** For a browser that refuses storage: answered for as long as the page stays loaded. */
let remembered = false;

/** Whether the bell offers push on this opening: the browser has not been asked, and the card has not been answered here (sc-113226). */
export function pushAskDue(): boolean {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return false;
  if (remembered) return false;

  try {
    return window.localStorage.getItem(ANSWERED) == null;
  } catch {
    return true;
  }
}

/** Per device: Turn on or Not now spends the card here for good; an opening left unanswered does not. */
export function markPushAnswered(): void {
  try {
    window.localStorage.setItem(ANSWERED, new Date().toISOString());
  } catch {
    // Storage refused: the card comes back on the next load.
    remembered = true;
  }
}
