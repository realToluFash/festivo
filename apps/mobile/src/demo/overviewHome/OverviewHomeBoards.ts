import { PAGES, PAGE_ORDER, homeHref, pageHref } from './overviewHomeRules.ts';

export interface OverviewHomeBoard {
  title: string;
  what: string;
  href: string;
}

export const OVERVIEW_HOME_BOARDS: readonly OverviewHomeBoard[] = [
  {
    title: 'Home · live',
    what: 'Banner with status and countdown, key facts, What’s next, then the three links',
    href: homeHref('populated'),
  },
  {
    title: 'Home · on the day',
    what: 'The day-of tools lead What’s next',
    href: homeHref('dayOf'),
  },
  {
    title: 'Home · draft without optional details',
    what: 'Setup steps lead What’s next; no venue, no countdown',
    href: homeHref('draft'),
  },
  {
    title: 'Home · the … menu open after scrolling',
    what: 'Edit, Share and Duplicate; Duplicate opens today’s duplication flow',
    href: homeHref('populated', true),
  },
  ...PAGE_ORDER.flatMap((page) => [
    {
      title: `${PAGES[page].title} · live`,
      what: 'Pushed inside the event; Back returns to Overview',
      href: pageHref(page, 'populated'),
    },
    {
      title: `${PAGES[page].title} · draft`,
      what: 'Missing values left out; an empty collection shows the shared empty state',
      href: pageHref(page, 'draft'),
    },
  ]),
];
