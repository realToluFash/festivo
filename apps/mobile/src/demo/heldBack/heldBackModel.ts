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

export interface HeldBoard {
  over: HeldOver;
  level: HeldLevel;
  spanish: boolean;
  long: boolean;
  pushed: boolean;
}

export function heldBoardOf(params: {
  over?: string;
  level?: string;
  lang?: string;
  long?: string;
  pushed?: string;
}): HeldBoard {
  return {
    over: HELD_OVERS.find((one) => one === params.over) ?? 'night',
    level: HELD_LEVELS.find((one) => one === params.level) ?? 'view',
    spanish: params.lang === 'es',
    long: params.long === '1',
    pushed: params.pushed === '1',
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
    ...(board.long === true ? ['long=1'] : []),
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
