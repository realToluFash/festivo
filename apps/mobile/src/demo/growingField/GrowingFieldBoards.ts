export interface GrowingFieldBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190498's states, each on a phone upright and an iPad either way: New event's growing fields centre one line, and the tall arrival note keeps its words at the top. */
export const GROWING_FIELD_BOARDS: readonly GrowingFieldBoard[] = [
  {
    title: 'Empty',
    what: 'Host 1 and Describe the image as tall as Event name, the caret centred; Arrival note four lines tall',
    href: '/demo/growing-field?state=empty',
  },
  {
    title: 'One line',
    what: 'A host’s name and a description already there as the form opens, each centred in its one-line box',
    href: '/demo/growing-field?state=one',
  },
  {
    title: 'One line, typing',
    what: 'Host 1 takes the keys; the name and the caret stay centred while it is edited',
    href: '/demo/growing-field?state=focused',
  },
  {
    title: 'Wrapping',
    what: 'Two-line values: each box grows to fit with even padding above and below, the caret in sight above the keys',
    href: '/demo/growing-field?state=wrapping',
  },
  {
    title: 'Cleared',
    what: 'Host 1 with the keys up and nothing typed: the box back at its one-line height, the caret centred; type, wrap, delete',
    href: '/demo/growing-field?state=cleared',
  },
  {
    title: 'Tall at rest',
    what: 'Arrival note with three lines and the keys up: words from the top; Clear returns it to four lines tall',
    href: '/demo/growing-field?state=tall',
  },
];
