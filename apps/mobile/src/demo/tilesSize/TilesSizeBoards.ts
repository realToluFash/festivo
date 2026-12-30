export interface TilesSizeBoard {
  title: string;
  what: string;
  href: string;
}

/** The states sc-131078 asks for: a 320dp Android phone at 200% and 180%, English and Portuguese, none chosen and the second chosen, a one-digit and a four-digit count. */
export const TILES_SIZE_BOARDS: readonly TilesSizeBoard[] = [
  {
    title: 'Guest tiles · default size · Portuguese',
    what: 'As on main: Com convite and Respostas side by side',
    href: '/demo/tiles-size?size=default&lang=pt',
  },
  {
    title: 'Guest tiles · 200% · English · none chosen',
    what: 'One above the other, every word whole at full size',
    href: '/demo/tiles-size?size=android200&lang=en',
  },
  {
    title: 'Guest tiles · 200% · Portuguese · none chosen',
    what: 'Respostas and 1 por responder whole, never Respost / as',
    href: '/demo/tiles-size?size=android200&lang=pt',
  },
  {
    title: 'Guest tiles · 200% · Portuguese · the second chosen',
    what: 'The tick beside Respostas, nothing moves',
    href: '/demo/tiles-size?size=android200&lang=pt&chosen=replied',
  },
  {
    title: 'Guest tiles · 200% · English · 1,250 · the second chosen',
    what: 'Each figure whole on one line, the tick beside Replies in',
    href: '/demo/tiles-size?size=android200&lang=en&chosen=replied&count=many',
  },
  {
    title: 'Guest tiles · 200% · Portuguese · 1.250',
    what: 'Vêm 1.060 and 70 por responder whole',
    href: '/demo/tiles-size?size=android200&lang=pt&count=many',
  },
  {
    title: 'Guest tiles · 180% · English · three guests',
    what: 'Side by side while every word fits whole',
    href: '/demo/tiles-size?size=android180&lang=en&count=three',
  },
  {
    title: 'Guest tiles · 180% · Portuguese · the second chosen',
    what: 'One above the other once Respostas would not fit beside its tick',
    href: '/demo/tiles-size?size=android180&lang=pt&chosen=replied',
  },
  {
    title: 'Guest tiles · 180% · English · 1,250',
    what: 'One above the other once 1,250 would not fit its tile',
    href: '/demo/tiles-size?size=android180&lang=en&count=many',
  },
];
