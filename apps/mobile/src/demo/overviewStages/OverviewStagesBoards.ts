import { stagesHref } from './overviewStagesRules.ts';

export interface OverviewStagesBoard {
  title: string;
  what: string;
  href: string;
}

export const OVERVIEW_STAGES_BOARDS: readonly OverviewStagesBoard[] = [
  {
    title: 'Setting up',
    what: 'A draft: Set up with Make live, then Coming up and the pages (boards 1, 6 and 10)',
    href: stagesHref('setup'),
  },
  {
    title: 'Planning',
    what: 'Four figures, what needs you, what is coming and the replies (boards 2, 7 and 11)',
    href: stagesHref('planning'),
  },
  {
    title: 'Planning, scrolled to the end',
    what: 'On a phone the cover’s one line stays under the bar (board 3)',
    href: stagesHref('planning', true),
  },
  {
    title: 'On the day',
    what: 'Who is missing with Cover beside the station, Now and Next, Service (boards 4, 8 and 12)',
    href: stagesHref('day'),
  },
  {
    title: 'On the day, scrolled to the end',
    what: 'Service, the one date still to come and the three pages (board 5)',
    href: stagesHref('day', true),
  },
  {
    title: 'On the day, offline',
    what: 'The band with the time of the last figures; Try again brings it back (board 9)',
    href: stagesHref('dayOffline'),
  },
  {
    title: 'On the day, after Bar is covered',
    what: 'The station’s row has gone and the toast has Undo (board 13)',
    href: stagesHref('dayCovered'),
  },
  {
    title: 'On the day, two people with one name',
    what: 'Ngozi Eze is due on Bar; another Ngozi Eze, a waiter, is still counted with those not here yet',
    href: stagesHref('daySameName'),
  },
  {
    title: 'On the day, five minutes to midnight',
    what: 'Last dance ends at 00:10 and the clock is 23:55 on Thu 5 Nov: 15 min left, Day 1 of 3',
    href: stagesHref('dayBeforeMidnight'),
  },
  {
    title: 'On the day, at midnight',
    what: 'The same item at 00:00 on Fri 6 Nov: 10 min left, Day 2 of 3',
    href: stagesHref('dayAtMidnight'),
  },
  {
    title: 'On the day, a large event with more wrong',
    what: 'One row a kind, three at most; All 4 opens the rest in the card (board 14)',
    href: stagesHref('dayLarge'),
  },
  {
    title: 'On the day, nothing wrong',
    what: 'Nothing needs you (board 15)',
    href: stagesHref('dayCalm'),
  },
  {
    title: 'On the day, a small event',
    what: 'No run of show, no staff and no seating, so no empty cards (board 16)',
    href: stagesHref('small'),
  },
  {
    title: 'After the event',
    what: 'A thank-you, how service went, hours worked and Duplicate (board 17)',
    href: stagesHref('finished'),
  },
  {
    title: 'Planning, for a member who can view',
    what: 'No budget and nothing to do (board 18)',
    href: stagesHref('canView'),
  },
  {
    title: 'A long name, with larger text',
    what: 'Text at 135% or your own size if larger; the figures become rows (board 19)',
    href: stagesHref('longName'),
  },
  {
    title: 'Loading',
    what: 'The bars with shapes of what is coming, read out as Loading the event (board 20)',
    href: stagesHref('loading'),
  },
  {
    title: 'The event did not load',
    what: 'Try again opens Planning (board 21)',
    href: stagesHref('failed'),
  },
  {
    title: 'One part did not load',
    what: 'The dates failed and the rest of the day stands (board 22)',
    href: stagesHref('partFailed'),
  },
];
