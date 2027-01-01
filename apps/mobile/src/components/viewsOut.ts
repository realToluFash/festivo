import type { ViewInstance } from 'react-native';

export const WINDOW_OVER = 'RN:ModalHostView';

/** `target` and each view around it, innermost first, stopping short of `page`. */
export function* outFrom(
  target: number | ViewInstance | undefined,
  page?: number | ViewInstance | null,
): Generator<ViewInstance> {
  let view = typeof target === 'object' ? target : null;
  while (view != null && view !== page) {
    yield view;
    view = view.parentElement as ViewInstance | null;
  }
}

/** Whether `target` is in a window over `page`, such as a menu the page draws: its events bubble to the page, and it measures in its own window. */
export function inWindowOver(
  target: number | ViewInstance | undefined,
  page?: number | ViewInstance | null,
): boolean {
  return [...outFrom(target, page)].some(({ tagName }) => tagName === WINDOW_OVER);
}
