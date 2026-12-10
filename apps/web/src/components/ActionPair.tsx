import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { usePhoneWidth } from '../phoneWidth.ts';

interface Row {
  stacked: boolean;
  need: number | null;
  words: string | null;
}

/** Whether the row is narrower than its children each on one line; their widths are read only while they share it. */
function unfitted(node: HTMLElement, row: Row): boolean {
  const words = [...node.children]
    .map((child) => child.textContent)
    .sort()
    .join('\n');

  if (row.words !== words) {
    if (row.stacked) {
      row.need = null;
      row.words = null;
      row.stacked = false;

      return false;
    }

    const children = [...node.children];
    const gap = Number.parseFloat(getComputedStyle(node).columnGap) || 0;
    row.need = children.reduce(
      (sum, child) => {
        const style = getComputedStyle(child);

        return (
          sum +
          child.getBoundingClientRect().width +
          (Number.parseFloat(style.marginLeft) || 0) +
          (Number.parseFloat(style.marginRight) || 0)
        );
      },
      gap * Math.max(children.length - 1, 0),
    );
    row.words = words;
  }

  row.stacked = (row.need ?? 0) > node.clientWidth + 0.5;

  return row.stacked;
}

/** Measured, so no language or breakpoint decides it. */
function useUnfit(box: RefObject<HTMLDivElement | null>, on: boolean): boolean {
  const [unfit, setUnfit] = useState(false);
  const row = useRef<Row>({ stacked: false, need: null, words: null });

  useLayoutEffect(() => {
    if (on && box.current != null) setUnfit(unfitted(box.current, row.current));
  });

  useEffect(() => {
    const node = box.current;
    if (!on || node == null || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(() => setUnfit(unfitted(node, row.current)));
    watch.observe(node);

    return () => watch.disconnect();
  }, [box, on]);

  return on && unfit;
}

/** Swapped in the markup, never by `column-reverse`, so Tab follows what is seen. */
export function ActionPair({
  dismiss,
  between,
  confirm,
  className,
  stacks = true,
}: {
  dismiss: ReactNode;
  /** A third choice, kept between the two whichever way they run. */
  between?: ReactNode;
  confirm: ReactNode;
  className?: string;
  /** False for a desk dialog shrunk to a narrow window: it keeps its one row, the way back first. 'unfit' stacks only once a label would otherwise wrap, at any width. */
  stacks?: boolean | 'unfit';
}) {
  const phone = usePhoneWidth();
  const box = useRef<HTMLDivElement>(null);
  const unfit = useUnfit(box, stacks === 'unfit');
  const stacked = stacks === 'unfit' ? unfit : stacks && phone;
  const held = useRef<HTMLElement | null>(null);

  // A browser drops focus from a node React moves, so the swap gives it back to the button that had it.
  useLayoutEffect(() => {
    const button = held.current;

    if (button?.isConnected === true && document.activeElement === document.body) {
      button.focus();
    }
  }, [stacked]);

  const pair = [
    <Fragment key="dismiss">{dismiss}</Fragment>,
    ...(between == null ? [] : [<Fragment key="between">{between}</Fragment>]),
    <Fragment key="confirm">{confirm}</Fragment>,
  ];

  return (
    <div
      ref={box}
      className={[
        'actions',
        'actions-pair',
        stacks === true ? null : stacked ? 'is-stacked' : 'is-row',
        stacks === 'unfit' ? 'is-fit' : null,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      onFocus={(event) => {
        held.current = event.target;
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;

        if (next instanceof Node && box.current?.contains(next) !== true) {
          held.current = null;
        }
      }}
    >
      {stacked ? pair.reverse() : pair}
    </div>
  );
}
