import {
  type RefObject,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useFontsArrived } from '../fontsArrived.ts';
import { usePhoneWidth } from '../phoneWidth.ts';
import {
  type BandRoom,
  type BandSteps,
  nameNeed,
  nextSteps,
  stepWanted,
} from '../routes/app/bandRoom.ts';
import { textWidth } from '../textWidth.ts';

/** sc-160238: the shell heads its desk page with the product's phone bar at 640 px or narrower; a shell that fits a phone keeps its own top. */
export const PhoneBarContext = createContext(false);

export function usePhoneBar(): boolean {
  return useContext(PhoneBarContext);
}

/** The shell's class at a phone's width: its bar (`.dp-bar`), unless it fits a phone (`.dp-fit`). */
export function usePhoneShell(fit: boolean): boolean {
  return usePhoneWidth() && !fit;
}

/** Pages that draw no Assistant start at its step, so they give up Menu's word and then the mark (sc-171004). */
export function nextBarSteps(
  steps: BandSteps,
  now: BandRoom,
  freed: readonly number[],
  floor: 0 | 1,
): BandSteps {
  const next = nextSteps(steps, now, freed);

  if (next >= floor) return next;

  return steps < 3 && stepWanted(now.room, now.frees, now.need, now.whole)
    ? ((steps + 1) as BandSteps)
    : steps;
}

function assistantIn(row: HTMLElement): HTMLElement | null {
  return row.querySelector<HTMLElement>(':scope > .ap-button, :scope > .ap-button-row .ap-button');
}

/** The name's room in the demo's bar, measured as the product's bar measures its own (bandRoom.ts). */
export function measureBar(row: HTMLElement, steps: BandSteps): BandRoom | null {
  const room = row.querySelector<HTMLElement>(':scope > .sw');
  const menu = row.querySelector<HTMLElement>(':scope > .dp-menu');
  const square = menu?.offsetHeight ?? 0;

  if (room == null || menu == null || square === 0) return null;

  const assistant = assistantIn(row);
  const overflow = Math.max(0, row.scrollWidth - row.clientWidth);
  const opener = room.querySelector<HTMLElement>('.sw-opener');
  const mark = opener?.querySelector(':scope > svg');
  const frees =
    [
      assistant == null ? 0 : assistant.offsetWidth - square,
      menu.offsetWidth - square,
      mark == null || opener == null
        ? 0
        : mark.getBoundingClientRect().width +
          (parseFloat(getComputedStyle(opener).columnGap) || 0),
    ][steps] ?? 0;
  const shown = room.querySelector<HTMLElement>('.sw-opener-name');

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

/** The product's three steps (sc-169519) for the demo's bar, measured from its Menu: Assistant's word, Menu's word, then the switcher's up-down mark. */
export function useBarSteps(
  menu: RefObject<HTMLElement | null>,
  on: boolean,
  remeasure: string,
): BandSteps {
  const [steps, setSteps] = useState<BandSteps>(0);
  const fontsIn = useFontsArrived(BAR_FONTS);
  const taken = useRef<{ steps: BandSteps; freed: number[]; key: string }>({
    steps: 0,
    freed: [],
    key: '',
  });
  const key = `${remeasure} ${fontsIn}`;

  useLayoutEffect(() => {
    const row = menu.current?.parentElement;
    const current = taken.current;

    if (!on || row == null) return;

    const measure = (): void => {
      const floor = assistantIn(row) == null ? 1 : 0;
      const name = row.querySelector(':scope > .sw .sw-opener-name')?.textContent ?? '';
      const now = measureBar(row, current.steps);
      const asked = `${key} ${floor} ${name}`;

      // What a taken step freed was measured for its own name, face and bar, so a new one starts again from the first step.
      if (now == null || current.key !== asked) {
        current.key = now == null ? '' : asked;
        current.freed = floor === 1 ? [0] : [];

        if (current.steps !== floor) {
          current.steps = floor;
          setSteps(floor);
          return;
        }
      }

      if (now == null) return;

      const next = nextBarSteps(current.steps, now, current.freed, floor);

      if (next > current.steps) current.freed[current.steps] = now.frees;
      current.freed.length = next;
      current.steps = next;
      setSteps(next);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);

    // The switcher grows and shrinks as Assistant arrives or a step is taken, where the bar itself keeps the window's width.
    for (const element of [row, row.querySelector(':scope > .sw')])
      if (element != null) observer.observe(element);

    return () => observer.disconnect();
  }, [menu, on, key, steps]);

  return on ? steps : 0;
}
