import { type FloorBox } from '@soirely/domain';
import { useLayoutEffect, useState } from 'react';

/** Every tool floating over the canvas, in the canvas's own pixels: what a colleague's pill keeps clear of, and, of the canvas's own children only, what the keyboard's focus does (sc-146691, sc-61042). */
export function floatBoxes(node: Element, floats = '.st-float'): FloorBox[] {
  const room = node.getBoundingClientRect();

  return toolsIn(node, floats).flatMap((bar) => {
    const box = bar.getBoundingClientRect();

    return box.width === 0 || box.height === 0
      ? []
      : [
          {
            x0: box.left - room.left,
            y0: box.top - room.top,
            x1: box.right - room.left,
            y1: box.bottom - room.top,
          },
        ];
  });
}

/** A column of tools counts as what it holds, not its box: the canvas beside a short bar, or below it, stays open (sc-146691). */
export function toolsIn(node: Element, floats = '.st-float'): Element[] {
  return [...node.querySelectorAll(floats)].flatMap((bar) =>
    bar.classList.contains('st-under-views') ? [...bar.children] : [bar],
  );
}

function sameBoxes(a: readonly FloorBox[], b: readonly FloorBox[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (box, k) =>
        box.x0 === b[k]!.x0 && box.y0 === b[k]!.y0 && box.x1 === b[k]!.x1 && box.y1 === b[k]!.y1,
    )
  );
}

function touchesFloat(record: MutationRecord): boolean {
  const float = (n: Node) =>
    n instanceof Element && (n.matches('.st-float') || n.querySelector('.st-float') != null);
  const inColumn =
    record.target instanceof Element && record.target.closest('.st-under-views') != null;

  return record.type === 'attributes'
    ? float(record.target) || inColumn
    : inColumn || [...record.addedNodes, ...record.removedNodes].some(float);
}

function measureTools(
  node: Element,
  setTools: (next: (now: readonly FloorBox[]) => readonly FloorBox[]) => void,
): void {
  const next = floatBoxes(node);

  setTools((now) => (sameBoxes(now, next) ? now : next));
}

/** Measured after every render, as a class on the canvas moves a tool without resizing it (sc-146691), and again once a tool appears, goes or resizes, or the canvas resizes. */
export function useTools(): [(node: HTMLDivElement | null) => void, readonly FloorBox[]] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [tools, setTools] = useState<readonly FloorBox[]>([]);

  useLayoutEffect(() => {
    if (node != null) measureTools(node, setTools);
  });

  useLayoutEffect(() => {
    if (node == null) return;
    if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    const measure = () => measureTools(node, setTools);
    const sized = new ResizeObserver(measure);
    const watchFloats = () =>
      [...node.querySelectorAll('.st-float'), ...toolsIn(node)].forEach((bar) =>
        sized.observe(bar),
      );
    const changed = new MutationObserver((records) => {
      if (!records.some(touchesFloat)) return;
      watchFloats();
      measure();
    });

    sized.observe(node);
    watchFloats();
    changed.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    return () => {
      sized.disconnect();
      changed.disconnect();
    };
  }, [node]);

  return [setNode, tools];
}
