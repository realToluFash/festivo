import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react';

import { lessMotion } from './leaving.ts';

/** Focus moves to where a step begins, and the page scrolls only as far as it must to show `whole` entire. */
export function focusStep(target: HTMLElement | null, whole: HTMLElement | null = target): void {
  if (target == null) return;

  target.focus({ preventScroll: true });
  whole?.scrollIntoView?.({
    block: 'nearest',
    inline: 'nearest',
    behavior: lessMotion() ? 'auto' : 'smooth',
  });
}

/** Call `arrive()` with the state change a click's answer brings; once it renders, focus lands on the ref. */
export function useStepFocus<T extends HTMLElement = HTMLHeadingElement>({
  onlyIfLost = false,
}: { onlyIfLost?: boolean } = {}): [RefObject<T | null>, () => void] {
  const ref = useRef<T>(null);
  const [arrivals, setArrivals] = useState(0);

  useLayoutEffect(() => {
    if (arrivals === 0) return;
    const held = document.activeElement;
    if (onlyIfLost && held != null && held !== document.body) return;

    focusStep(ref.current);
  }, [arrivals, onlyIfLost]);

  const arrive = useCallback(() => setArrivals((count) => count + 1), []);

  return [ref, arrive];
}

/** A refused field's line opens under it, and at 320 px that is below a dialog's edge: the whole field is scrolled into view. */
export function useRefusalInView(
  input: RefObject<HTMLElement | null>,
  refusal: string | undefined,
): void {
  useLayoutEffect(() => {
    if (refusal == null) return;

    input.current?.closest('.desk-field')?.scrollIntoView?.({ block: 'nearest' });
  }, [input, refusal]);
}

type Find = () => HTMLElement | null | undefined;

/** Call `land(find)` as a step closes; focus goes to what `find` returns at the first render that has it. */
export function useFocusOnceShown(): (find: Find) => void {
  const pending = useRef<Find | null>(null);
  const [, setRequests] = useState(0);

  useLayoutEffect(() => {
    const target = pending.current?.();
    if (target == null) return;

    pending.current = null;
    focusStep(target);
  });

  return useCallback((find: Find) => {
    pending.current = find;
    setRequests((count) => count + 1);
  }, []);
}

/** A control that goes while it holds focus hands it to what `find` returns, never to the page's body. */
export function useFocusWhenGone(shown: boolean, find: Find): void {
  const was = useRef(shown);

  useLayoutEffect(() => {
    const went = was.current && !shown;
    was.current = shown;
    if (!went) return;

    const held = document.activeElement;
    if (held == null || held === document.body) find()?.focus();
  });
}

/** The next notice's words, or else the page's heading: what a person reads on to once `notice` closes. */
export function afterNotice(notice: HTMLElement | null): HTMLElement | null {
  if (notice == null) return null;

  const next = Array.from(document.querySelectorAll<HTMLElement>('[data-notice-lead], h1')).find(
    (candidate) =>
      !notice.contains(candidate) &&
      (notice.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );

  return next == null ? null : landOnNotice(next);
}

/** Marks `el` as where focus lands for a notice, until focus leaves it; the caller moves focus there. */
export function landOnNotice(el: HTMLElement): HTMLElement {
  return markLanding(el, 'data-notice-landing');
}

/** Marks a control as where focus lands for a notice, ringed as Tab rings it rather than with the notice outline (sc-134292). */
export function landOnControl(el: HTMLElement): HTMLElement {
  return markLanding(el, 'data-control-landing');
}

/** Marks `el` with `attribute` until focus leaves it for somewhere else on the page; a control keeps its place in the Tab order. */
export function markLanding(el: HTMLElement, attribute: string): HTMLElement {
  if (el.tabIndex < 0) el.tabIndex = -1;
  el.setAttribute(attribute, '');
  onFocusLeaves(el, () => el.removeAttribute(attribute));

  return el;
}

/** Calls `left` once focus moves off `el`, but not when the whole window loses focus and `el` keeps it. */
export function onFocusLeaves(el: HTMLElement, left: () => void): () => void {
  function blurred(): void {
    if (!document.hasFocus() && document.activeElement === el) return;

    el.removeEventListener('blur', blurred);
    left();
  }

  el.addEventListener('blur', blurred);

  return () => el.removeEventListener('blur', blurred);
}
