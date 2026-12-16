import type { SeatingView } from './SeatingCards.tsx';

const KEY = 'soirely.seating.view';
const VIEWS: readonly SeatingView[] = ['plan', 'tables', 'list'];

/** The view this device last used; a first visit, or storage that will not answer, opens the Floor plan (sc-4016). */
export function keptView(): SeatingView {
  try {
    const kept = window.localStorage.getItem(KEY);

    return VIEWS.find((view) => view === kept) ?? 'plan';
  } catch {
    return 'plan';
  }
}

export function keepView(view: SeatingView): void {
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    // The choice just is not remembered.
  }
}
