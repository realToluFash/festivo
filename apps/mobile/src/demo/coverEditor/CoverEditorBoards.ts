import { STATES, STATE_ORDER, coverHref } from './coverEditorRules.ts';

export interface CoverEditorBoard {
  title: string;
  what: string;
  href: string;
}

const GROUP = {
  path: 'The path',
  more: 'More',
  fails: 'What fails',
  card: 'A picture guests can open',
  colour: 'A colour (sc-190511)',
} as const;

const AS_DRAWN: readonly CoverEditorBoard[] = STATE_ORDER.flatMap((state) => {
  const { board, title, what, group } = STATES[state];
  const atEnd = state === 'older' || state === 'card';
  const one = {
    title: `${GROUP[group]} · ${title}`,
    what: `${what} (board ${board === '26 and 27' ? '26' : board})`,
    href: coverHref(state, { atEnd }),
  };
  if (state !== 'cardNotSaved') return [one];

  return [
    one,
    {
      title: `${GROUP[group]} · ${title}, its end`,
      what: 'The same part scrolled to its end: the description typed stays, and Remove photo (board 27)',
      href: coverHref(state, { atEnd: true }),
    },
  ];
});

/** What a board cannot show: a step of the stand-in library, upload or save failing once, and the other sample photos. */
const WALKS: readonly CoverEditorBoard[] = [
  {
    title: 'Walk · The library hands over a photo it cannot open',
    what: 'From no photo yet: Upload a photo fails once, then opens the editor',
    href: coverHref('none', { fails: ['open'] }),
  },
  {
    title: 'Walk · The crop cannot be prepared, then the upload fails',
    what: 'From no photo yet: Done fails twice with its two lines, the framing kept, then goes through',
    href: coverHref('none', { fails: ['prepare', 'upload'] }),
  },
  {
    title: 'Walk · A first cover whose save fails once',
    what: 'From no photo yet: Use this photo fails, then saves with the same upload',
    href: coverHref('none', { fails: ['save'] }),
  },
  {
    title: 'Walk · A replacement whose save fails once',
    what: 'From the saved crop: Change photo, Done, Save fails, then saves with the same upload',
    href: coverHref('reopened', { fails: ['save'] }),
  },
  {
    title: 'Walk · A shared card whose replacement fails to save once',
    what: 'From the card with old details: Replace, Done, Save fails with the consequence kept, then saves',
    href: coverHref('stale', { fails: ['save'] }),
  },
  {
    title: 'Walk · A photo 200 pixels square',
    what: 'From no photo yet the library hands over the smallest sample: blurry, and still usable',
    href: coverHref('none', { hands: 'tiny' }),
  },
  {
    title: 'Walk · A square photo over a saved cover',
    what: 'From the saved crop the library hands over the 1080 square',
    href: coverHref('reopened', { hands: 'square' }),
  },
];

export const COVER_EDITOR_BOARDS: readonly CoverEditorBoard[] = [...AS_DRAWN, ...WALKS];
