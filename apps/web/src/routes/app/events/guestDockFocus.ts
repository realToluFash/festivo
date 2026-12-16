import { type RefObject, useEffect, useLayoutEffect } from 'react';
import type { RemovedTogether } from '@soirely/api-client';

const EMPTY_EVENT_DOCK_GAP = 8;

export function useGuestDockFocus(
  page: RefObject<HTMLDivElement | null>,
  dockRef: RefObject<HTMLDivElement | null>,
  dockShown: boolean,
): void {
  useEffect(() => {
    const area = page.current;
    if (!dockShown || area == null) return;

    let tabbing = false;
    let frame = 0;

    function keyDown(event: KeyboardEvent): void {
      tabbing = event.key === 'Tab';
    }

    function stopTabbing(): void {
      tabbing = false;
    }

    function pointerDown(): void {
      stopTabbing();
      cancelAnimationFrame(frame);
    }

    function reveal(event: FocusEvent): void {
      const target = event.target;
      const dock = dockRef.current;
      if (
        !tabbing ||
        !(target instanceof HTMLElement) ||
        dock == null ||
        dock.contains(target) ||
        getComputedStyle(dock).position !== 'fixed'
      ) {
        return;
      }

      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.activeElement === target && dock.isConnected) revealAboveDock(target, dock);
      });
    }

    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', stopTabbing, true);
    window.addEventListener('pointerdown', pointerDown, true);
    area.addEventListener('focusin', reveal);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', stopTabbing, true);
      window.removeEventListener('pointerdown', pointerDown, true);
      area.removeEventListener('focusin', reveal);
    };
  }, [page, dockRef, dockShown]);
}

export function useRevealAfterRemoval(
  page: RefObject<HTMLDivElement | null>,
  dockRef: RefObject<HTMLDivElement | null>,
  removal: RemovedTogether | null,
): void {
  useLayoutEffect(() => {
    const area = page.current;
    const dock = dockRef.current;
    if (
      !removal?.guests ||
      area == null ||
      dock == null ||
      getComputedStyle(dock).position !== 'fixed'
    ) {
      return;
    }

    const listContent = area.querySelectorAll<HTMLElement>('.gs-list :is(.gs-row, .gs-none)');
    const target =
      listContent[listContent.length - 1] ?? area.querySelector<HTMLElement>('.gs-card.is-page');
    if (target == null) return;

    const scroller = scrollContainer(target);
    const top = scroller?.getBoundingClientRect().top ?? 0;
    const dockTop = dock.getBoundingClientRect().top;
    const bounds = target.getBoundingClientRect();
    // Scroll clamping can leave a fraction of a device pixel above the reserved room.
    const visibleAtTop = bounds.bottom - top >= 1 / window.devicePixelRatio;
    if (dockTop <= top || visibleAtTop || bounds.height <= 0) return;

    const heading = target.querySelector('.gs-says');
    const action = target.querySelector('.ev-card-foot .desk-step');
    const distance =
      heading != null && action != null
        ? Math.min(
            action.getBoundingClientRect().bottom + EMPTY_EVENT_DOCK_GAP - dockTop,
            heading.getBoundingClientRect().top - top,
          )
        : Math.max(bounds.top - top, bounds.bottom - dockTop);

    scrollBy(scroller, distance);
  }, [page, dockRef, removal]);
}

function scrollContainer(target: HTMLElement): HTMLElement | null {
  const card = target.closest<HTMLElement>('.shell-content.is-card');

  return card != null && getComputedStyle(card).overflowY === 'auto' ? card : null;
}

function scrollBy(scroller: HTMLElement | null, distance: number): void {
  if (scroller == null) window.scrollBy(0, distance);
  else scroller.scrollTop += distance;
}

function revealAboveDock(target: HTMLElement, dock: HTMLElement): void {
  const scroller = scrollContainer(target);
  const top = scroller?.getBoundingClientRect().top ?? 0;
  const dockTop = dock.getBoundingClientRect().top;
  const room = dockTop - top;
  if (room <= 0) return;

  const bounds = target.getBoundingClientRect();
  const { outlineWidth, outlineOffset } = getComputedStyle(target);
  const ring = Math.max(0, (parseFloat(outlineWidth) || 0) + (parseFloat(outlineOffset) || 0));
  const height = Math.min(bounds.height + 2 * ring, room);
  const covered = Math.ceil(bounds.top - ring + height - dockTop);
  if (covered <= 0) return;

  scrollBy(scroller, covered);
}
