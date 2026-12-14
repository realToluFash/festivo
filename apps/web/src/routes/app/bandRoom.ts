import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { useFontsArrived } from '../../fontsArrived.ts';
import { textWidth } from '../../textWidth.ts';

/** What the bar gives up for the name, in this order (sc-169519): Assistant's word, Menu's word, the switcher's up-down mark. */
export type BandSteps = 0 | 1 | 2 | 3;

export interface BandRoom {
  /** The name's room now, less whatever the row overflows by. */
  room: number;
  need: number;
  whole: number;
  /** What the next step not yet taken would free, measured as it shows. */
  frees: number;
}

export function nameNeed(
  name: string,
  measure: (text: string) => number,
): { need: number; whole: number } {
  const characters = Array.from(name);
  const whole = measure(name);

  return {
    need:
      characters.length <= 6
        ? whole
        : Math.min(whole, measure(`${characters.slice(0, 6).join('')}…`)),
    whole,
  };
}

/** Whether a step freeing `frees` is wanted where the name has `room`: it is short of six characters, or cut and would show whole. */
export function stepWanted(room: number, frees: number, need: number, whole: number): boolean {
  return room < need || (room < whole && room + frees >= whole);
}

/** How far a scaled screen's rounded widths can be off; a step goes back only where it is unwanted by this much, so it is never taken again at the same width. */
const SLACK = 2;

/** One step at a time: the last step goes back where putting back what it freed leaves it unwanted, otherwise the next is taken where wanted. */
export function nextSteps(
  steps: BandSteps,
  now: BandRoom,
  freed: readonly number[],
  floor: 0 | 1 = 0,
): BandSteps {
  if (steps > floor) {
    const last = freed[steps - 1] ?? 0;

    if (!stepWanted(now.room - last - SLACK, last + 2 * SLACK, now.need, now.whole))
      return (steps - 1) as BandSteps;
  }

  return steps < 3 && stepWanted(now.room, now.frees, now.need, now.whole)
    ? ((steps + 1) as BandSteps)
    : steps;
}

function measureRoom(
  sidebar: HTMLElement | null,
  assistant: HTMLElement | null,
  steps: BandSteps,
): BandRoom | null {
  const row = sidebar?.querySelector<HTMLElement>('.today-side');
  const room =
    row?.querySelector<HTMLElement>('.org-switcher') ??
    row?.querySelector<HTMLElement>('.today-logo');
  const menu = row?.querySelector<HTMLElement>('.shell-menu-button');
  const square = assistant?.offsetHeight ?? menu?.offsetHeight;

  if (row == null || room == null || square == null) return null;

  const overflow = Math.max(0, row.scrollWidth - row.clientWidth);
  const shown = room.querySelector<HTMLElement>('.sw-opener-name');
  const opener = room.querySelector<HTMLElement>('.sw-opener');
  const mark = opener?.querySelector(':scope > svg');
  const frees =
    [
      (assistant?.offsetWidth ?? square) - square,
      (menu?.offsetWidth ?? square) - square,
      mark == null || opener == null
        ? 0
        : mark.getBoundingClientRect().width +
          (parseFloat(getComputedStyle(opener).columnGap) || 0),
    ][steps] ?? 0;

  if (shown == null)
    return { room: room.offsetWidth - overflow, need: square, whole: square, frees };

  const font = getComputedStyle(shown).font;

  return {
    room: shown.clientWidth - overflow,
    ...nameNeed(shown.textContent ?? '', (text) =>
      Math.ceil(textWidth(text, font, (each) => Array.from(each).length * 7)),
    ),
    frees,
  };
}

const BAR_FONTS = ['600 15px "Instrument Sans"'];

export function useBandSteps(
  sidebar: RefObject<HTMLElement | null>,
  band: RefObject<HTMLElement | null>,
  remeasure: string,
): BandSteps {
  const [steps, setSteps] = useState<BandSteps>(0);
  const fontsIn = useFontsArrived(BAR_FONTS);
  const taken = useRef<{ steps: BandSteps; freed: number[]; key: string; floor: 0 | 1 }>({
    steps: 0,
    freed: [],
    key: '',
    floor: 0,
  });
  const key = `${remeasure} ${fontsIn}`;

  useLayoutEffect(() => {
    const current = taken.current;
    const header = band.current;

    const measure = (): void => {
      if (header == null) {
        current.steps = 0;
        current.freed = [];
        current.key = '';
        setSteps(0);
        return;
      }

      // Observers can fire again before React applies the measured step to the bar.
      if (current.steps !== steps) return;

      const assistant = header.querySelector<HTMLElement>('.ap-button');
      const floor = assistant == null ? 1 : 0;

      if (current.key !== key || current.floor !== floor) {
        current.key = key;
        current.floor = floor;
        current.freed = [];

        if (current.steps !== floor) {
          current.steps = floor;
          setSteps(floor);
          return;
        }
      }

      const now = measureRoom(sidebar.current, assistant, current.steps);

      if (now == null) {
        current.steps = floor;
        current.freed = [];
        setSteps(floor);
        return;
      }

      const next = nextSteps(current.steps, now, current.freed, floor);

      if (next > current.steps) current.freed[current.steps] = now.frees;
      current.freed.length = next;
      current.steps = next;
      setSteps(next);
    };

    measure();

    if (header == null) return;

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);

    for (const element of [sidebar.current, header])
      if (element != null) observer?.observe(element);

    const content = new MutationObserver(measure);
    content.observe(header, { childList: true });

    return () => {
      observer?.disconnect();
      content.disconnect();
    };
  }, [sidebar, band, key, steps]);

  return steps;
}
