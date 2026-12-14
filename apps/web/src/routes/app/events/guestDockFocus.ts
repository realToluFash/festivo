import { type RefObject, useEffect } from 'react';

export function useGuestDockFocus(
  page: RefObject<HTMLDivElement | null>,
  selectionDock: RefObject<HTMLDivElement | null>,
  barShown: boolean,
): void {
  useEffect(() => {
    const area = page.current;
    if (!barShown || area == null) return;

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
      const dock = selectionDock.current;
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
  }, [page, selectionDock, barShown]);
}

function revealAboveDock(target: HTMLElement, dock: HTMLElement): void {
  const card = target.closest<HTMLElement>('.shell-content.is-card');
  const scroller = card != null && getComputedStyle(card).overflowY === 'auto' ? card : null;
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

  if (scroller == null) window.scrollBy(0, covered);
  else scroller.scrollTop += covered;
}
