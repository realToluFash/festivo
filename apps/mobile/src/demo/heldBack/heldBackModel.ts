import type { LayoutKind } from '../../layout/classify.ts';
import type { InsideLevel } from '../doorCode/RedeemModel.ts';
import { PERSON } from '../staffLink/StaffLinkModel.ts';

/** What a link or a push opened the held event over (sc-113614); `landing` is the event the account landed on, with nothing behind it (sc-71). */
export const HELD_OVERS = ['night', 'link', 'untitled', 'landing'] as const;
export type HeldOver = (typeof HELD_OVERS)[number];

export const HELD_LEVELS = ['view', 'checks', 'service'] as const;
export type HeldLevel = (typeof HELD_LEVELS)[number];

export const LEVEL_OF: Record<HeldLevel, InsideLevel> = {
  view: 'Can view',
  checks: 'Can check guests in',
  service: 'Can work the floor',
};

/** Your night's event, whose name ‹ reads over it. */
export const NIGHT_EVENT = 'Adébáyọ̀ at 60';
/** sc-113614's fit check: 40 characters, whole on ‹'s row or Back. */
export const LONG_NIGHT_EVENT = 'Adaeze and Tunde’s wedding at Eko Hotels';

/** sc-169463: the assistant on the bare Overview, closed, open empty, open on one of Overview's questions, Off or Unavailable, or on the All dates its Summarise answer opened, the conversation kept. */
export const HELD_ASKS = [
  'closed',
  'open',
  'summary',
  'late',
  'off',
  'unavailable',
  'dates',
] as const;
export type HeldAsk = (typeof HELD_ASKS)[number];

export interface HeldBoard {
  over: HeldOver;
  level: HeldLevel;
  spanish: boolean;
  french: boolean;
  long: boolean;
  pushed: boolean;
  ask: HeldAsk;
}

export function heldBoardOf(params: {
  over?: string;
  level?: string;
  lang?: string;
  long?: string;
  pushed?: string;
  ask?: string;
}): HeldBoard {
  return {
    over: HELD_OVERS.find((one) => one === params.over) ?? 'night',
    level: HELD_LEVELS.find((one) => one === params.level) ?? 'view',
    spanish: params.lang === 'es',
    french: params.lang === 'fr',
    long: params.long === '1',
    pushed: params.pushed === '1',
    ask: HELD_ASKS.find((one) => one === params.ask) ?? 'closed',
  };
}

/** The screen behind and where ‹ returns: its title, or null for a screen with no title, which reads Back (sc-108272). */
export function heldBehind(board: HeldBoard): { name: string | null; href: string } | null {
  switch (board.over) {
    case 'night':
      return {
        name: board.long ? LONG_NIGHT_EVENT : NIGHT_EVENT,
        href: '/demo/my-night?state=app',
      };
    case 'link':
      return { name: PERSON.name, href: '/demo/staff-link' };
    case 'untitled':
      return { name: null, href: '/demo' };
    case 'landing':
      return null;
  }
}

/** Whether the event draws ‹ above its page: something behind it, on Overview, on a phone or upright; landscape keeps its sidebar (sc-113614). */
export function showsBehind(kind: LayoutKind, at: 'overview' | 'people', behind: boolean): boolean {
  return behind && at === 'overview' && kind !== 'tabletLandscape';
}

/** A board opens the screen behind first and pushes the event over it, so ‹, the edge swipe and Android's back all pop to that screen as it was left. */
export function opensBehindFirst(board: HeldBoard): boolean {
  return !board.pushed && heldBehind(board) != null;
}

export function heldHref(board: Partial<HeldBoard>): string {
  const query = [
    `over=${board.over ?? 'night'}`,
    `level=${board.level ?? 'view'}`,
    ...(board.spanish === true ? ['lang=es'] : []),
    ...(board.french === true ? ['lang=fr'] : []),
    ...(board.long === true ? ['long=1'] : []),
    ...(board.ask == null || board.ask === 'closed' ? [] : [`ask=${board.ask}`]),
    ...(board.pushed === true ? ['pushed=1'] : []),
  ];

  return `/demo/held-back?${query.join('&')}`;
}

const OVER_WORDS: Record<HeldOver, string> = {
  night: 'over Your night',
  link: 'over a staff link',
  untitled: 'over a screen with no title',
  landing: 'where the account landed',
};

const LEVEL_WORDS: Record<HeldLevel, string> = {
  view: 'Can view',
  checks: 'Can check guests in',
  service: 'a service level (Can work the floor)',
};

export const HELD_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...HELD_LEVELS.flatMap((level) =>
    (['night', 'link', 'untitled'] as const).map((over) => ({
      title: `‹ ${OVER_WORDS[over]} · ${LEVEL_WORDS[level]}`,
      what:
        over === 'night'
          ? `‹ ${NIGHT_EVENT} above the card, back to Your night`
          : over === 'link'
            ? `‹ ${PERSON.name} above the card, back to the link`
            : '‹ Back above the card, back to that screen',
      href: heldHref({ over, level }),
    })),
  ),
  {
    title: '‹ over Your night · a 40-character name',
    what: 'iPhone SE: the name whole, or ‹ Back where it will not sit whole, never shrunk or cut',
    href: heldHref({ over: 'night', level: 'view', long: true }),
  },
  {
    title: '‹ over Your night · a 40-character name, Spanish',
    what: 'iPhone SE in Spanish: the name whole, or ‹ Volver',
    href: heldHref({ over: 'night', level: 'view', long: true, spanish: true }),
  },
  {
    title: 'The event the account landed on',
    what: 'Nothing behind it (sc-71): no ‹, and the edge swipe does nothing',
    href: heldHref({ over: 'landing', level: 'view' }),
  },
];

/** sc-169463: Assistant on the bare Overview, phone, upright and on its side, with ‹ and without it, in English and French. */
export const HELD_ASSISTANT_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'With ‹ · Can view',
    what: '‹ Adébáyọ̀ at 60 and Assistant on one row, no bell; on its side, Assistant above the card',
    href: heldHref({ over: 'night', level: 'view' }),
  },
  {
    title: 'Without ‹ · Can view',
    what: 'Where the account landed: Assistant alone at the row’s end, no bell',
    href: heldHref({ over: 'landing', level: 'view' }),
  },
  {
    title: 'With ‹ · French, a 40-character name',
    what: 'iPhone SE: ‹ Retour where the name will not sit whole beside Assistant, neither cut short',
    href: heldHref({ over: 'night', level: 'view', long: true, french: true }),
  },
  {
    title: 'Without ‹ · French',
    what: 'Assistant alone at the row’s end, in French',
    href: heldHref({ over: 'landing', level: 'view', french: true }),
  },
  {
    title: 'With ‹ · Can check guests in',
    what: 'Assistant beside ‹, Check in on the card as before',
    href: heldHref({ over: 'link', level: 'checks' }),
  },
  {
    title: 'With ‹ · a service level',
    what: 'Assistant beside ‹ on Overview alone',
    href: heldHref({ over: 'night', level: 'service' }),
  },
  {
    title: 'Without ‹ · a service level',
    what: 'Assistant alone at the row’s end',
    href: heldHref({ over: 'landing', level: 'service' }),
  },
  {
    title: 'Open · empty, Can view',
    what: 'The sheet, or the 372 pt panel on its side: Summarise where we stand and What’s late?, no drafting chip',
    href: heldHref({ over: 'night', level: 'view', ask: 'open' }),
  },
  {
    title: 'Summarise · Can view',
    what: 'Guests →, Seating → and All dates → open; Messages and Budget plain; five in Looked at, no budget',
    href: heldHref({ over: 'night', level: 'view', ask: 'summary' }),
  },
  {
    title: 'Summarise · a service level',
    what: 'Only Dates with All dates →; the event’s details and dates in Looked at',
    href: heldHref({ over: 'landing', level: 'service', ask: 'summary' }),
  },
  {
    title: 'What’s late? · Can view',
    what: 'Agree the toasts links Schedule →, which opens; Confirm the cake links All dates →',
    href: heldHref({ over: 'night', level: 'view', ask: 'late' }),
  },
  {
    title: 'What’s late? · a service level',
    what: 'Schedule plain, All dates → opens the event’s own All dates with the conversation kept',
    href: heldHref({ over: 'night', level: 'service', ask: 'late' }),
  },
  {
    title: 'All dates · Can view',
    what: 'All dates → from Summarise: the naming day’s four dates, ‹ Back to event; upright the tabs and on its side the sidebar are Can view’s, with no Messages or Budget',
    href: heldHref({ over: 'night', level: 'view', ask: 'dates' }),
  },
  {
    title: 'All dates · Can view, French',
    what: 'The same page in French: the title, the intro and the rows’ marks',
    href: heldHref({ over: 'night', level: 'view', ask: 'dates', french: true }),
  },
  {
    title: 'All dates · a service level',
    what: 'The same four dates, and Overview alone in the tabs and the sidebar',
    href: heldHref({ over: 'night', level: 'service', ask: 'dates' }),
  },
  {
    title: 'All dates · a service level, French',
    what: 'The service level’s page in French, Overview alone around it',
    href: heldHref({ over: 'landing', level: 'service', ask: 'dates', french: true }),
  },
  {
    title: 'Unavailable',
    what: 'Assistant disabled, with its line under the row',
    href: heldHref({ over: 'night', level: 'view', ask: 'unavailable' }),
  },
  {
    title: 'Off',
    what: 'No Assistant: the top as sc-113614 drew it',
    href: heldHref({ over: 'night', level: 'view', ask: 'off' }),
  },
];
