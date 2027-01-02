import { barFits } from '../../kit/keyboard.ts';

export interface KeysFit {
  keysUp: boolean;
  /** From the page's top to the keys. */
  room: number;
  bar: number;
  foot: number;
  /** The field typed in, from its label to its error; 0 before there is one. */
  field: number;
}

/** What goes into the form while the keys are up, so that the field typed in can be seen whole: Create event first, then the bar. Each stays in place where the field fits with it there, and both are back once the keys go (sc-190500, decided 1 Jan 2027). */
export function intoForm({ keysUp, room, bar, foot, field }: KeysFit): {
  foot: boolean;
  bar: boolean;
} {
  const fits = (pinned: number) =>
    !keysUp || field === 0 || barFits({ room, field, bar: pinned, margin: 0 });

  return { foot: !fits(bar + foot), bar: !fits(bar) };
}
