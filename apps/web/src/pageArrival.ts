import { createContext } from 'react';

import { markLanding, onFocusLeaves } from './stepFocus.ts';

/** Whether the page on screen is still waiting for where it begins to show (components/PageArrival.tsx). */
export const Arriving = createContext(false);

/** Focus lands on the first of these to show, unless the person moves it first. */
export function arriveAt(find: () => HTMLElement | null, done: () => void): () => void {
  const observer = new MutationObserver(attempt);
  let arriving = true;

  function stop(): void {
    if (!arriving) return;

    arriving = false;
    observer.disconnect();
    document.removeEventListener('focusin', stop, true);
    document.removeEventListener('pointerdown', stop, true);
    done();
  }

  function attempt(): void {
    const target = find();

    if (target == null) return;

    stop();
    // A heading is not focusable until it is told it may be; -1 keeps it out of the Tab order.
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    if (target.getBoundingClientRect().bottom > window.innerHeight) holdInView(target);
  }

  releaseHold();
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('focusin', stop, true);
  document.addEventListener('pointerdown', stop, true);
  attempt();

  return stop;
}

const LOADING = '.desk-loading, [aria-busy="true"]';
const PERSON_MOVES = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

let releaseHold = (): void => undefined;

/** Scrolls `target` to the top, its ring clear of the edge, and keeps it there until the page has loaded and stopped rising in (sc-126196). */
function holdInView(target: HTMLElement): void {
  const observer = new MutationObserver(settle);
  const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle);
  const moves = movesOf(target);
  let moving = moves.length;
  let holding = true;
  let forgetFocus = (): void => undefined;

  function loaded(): boolean {
    return moving === 0 && document.querySelector(LOADING) == null;
  }

  function moved(): void {
    moving -= 1;
    if (holding) settle();
  }

  function release(): void {
    holding = false;
    observer.disconnect();
    resizes?.disconnect();
    for (const move of PERSON_MOVES) document.removeEventListener(move, release, true);
    forgetFocus();
    releaseHold = () => undefined;
  }

  function settle(): void {
    if (!target.isConnected) return release();

    const margin = parseFloat(getComputedStyle(target).scrollMarginBlockStart) || 0;

    if (Math.abs(target.getBoundingClientRect().top - margin) > 1) {
      target.scrollIntoView({ block: 'start' });
    }
    if (loaded()) release();
  }

  releaseHold();
  markLanding(target, 'data-arrival-landing');
  target.scrollIntoView({ block: 'start' });
  if (loaded()) return;

  for (const move of moves) void move.finished.then(moved, moved);

  releaseHold = release;
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  resizes?.observe(document.body);
  for (const move of PERSON_MOVES) document.addEventListener(move, release, true);
  forgetFocus = onFocusLeaves(target, release);
}

/** The animations still carrying `target` as the page enters, such as `#content`'s rise-in, which a scroll made mid-way leaves short. */
function movesOf(target: HTMLElement): Animation[] {
  if (typeof document.getAnimations !== 'function') return [];

  return document
    .getAnimations()
    .filter((one) => (one.effect as KeyframeEffect | null)?.target?.contains(target) === true);
}

/** A notice that answers the click, or says the page did not load, comes before the heading. */
export function pageStart(): HTMLElement | null {
  const heading = document.querySelector<HTMLElement>('h1');

  return (
    document.querySelector<HTMLElement>('[data-page-focus]') ??
    // A heading drawn while the page loads is replaced by the loaded page's, so focus waits for that one.
    (heading?.hasAttribute('data-page-waits') === true ? null : heading)
  );
}

export function unasked(state: unknown): boolean {
  return typeof state === 'object' && state != null && 'unasked' in state && state.unasked === true;
}

/** A page that opens on its own, such as Sign in after a session ended, says so in its navigation's state. */
export const UNASKED = { unasked: true } as const;

export const HANDLED_FOCUS = { focusHandled: true } as const;

export function focusHandled(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state != null &&
    'focusHandled' in state &&
    state.focusHandled === true
  );
}

/** The page fades in as it opens, rising when the person goes on and dropping when they go back. */
export function enter(page: HTMLElement | null, back: boolean): void {
  if (page == null) return;

  delete page.dataset.enter;
  void page.offsetWidth; // a reflow, so the same animation starts again on the next page
  page.dataset.enter = back ? 'back' : 'forward';
}
