import type { StateName } from './todayHomeStates.ts';

export interface TodayHomeBoard {
  title: string;
  what: string;
  href: string;
}

const board = (state: StateName, title: string, what: string): TodayHomeBoard => ({
  title,
  what,
  href: `/demo/today?state=${state}`,
});

const inLanguage = (state: StateName, words: string, title: string): TodayHomeBoard => ({
  title,
  what: 'Every word, date and number in that language',
  href: `/demo/today?state=${state}&words=${words}`,
});

export const TODAY_HOME_BOARDS: readonly TodayHomeBoard[] = [
  {
    title: 'A planning day, in the morning',
    what: 'Its counts by urgency, four things that need you, the next 7 days and your events (board 1)',
    href: '/demo/today',
  },
  board(
    'planningAfternoon',
    'The same day, in the afternoon',
    'Read on to the week, with the page’s name in the bar (board 2)',
  ),
  board('planningNight', 'The same day, late in the evening', 'The day is still today’s (board 3)'),
  board(
    'eventDay',
    'The morning of an event',
    'It starts today, by its hour, and nothing is live yet (board 4)',
  ),
  board('manyDue', 'Everything is due in the next 7 days', 'One group of four (board 5)'),
  board('oneLater', 'One thing, later', 'One count, and the strip still full (board 6)'),
  board(
    'quiet',
    'Nothing needs you, and nothing on',
    'What comes next stands in the week’s place (board 7)',
  ),
  board('first', 'No events yet, for an owner', 'The way to the first one (board 8)'),
  board(
    'firstMember',
    'No events yet, for a member',
    'Who can create one, and where theirs will be (board 19)',
  ),
  board(
    'weekLine',
    'One thing due in the next 7 days, one later',
    'Today holds nothing, and says so (board 20)',
  ),
  board('live', 'An event under way', 'What is on now, until when, and what is next (board 9)'),
  board('late', 'Running late', 'How far behind, once, and Next with both hours (board 10)'),
  board('longCue', 'A long title on now', 'Two lines of it on a phone (board 11)'),
  board('between', 'Between two items', 'Next leads, with its hour (board 12)'),
  board(
    'beforeFirst',
    'Live, before the first item',
    'Next leads, and nothing has begun (board 13)',
  ),
  board('arriving', 'Guests arriving before the first item', 'The ring starts to fill (board 22)'),
  board('allDone', 'The programme is done', 'The day’s end, and every stop filled (board 14)'),
  board('oneDay', 'An event with no run of show', 'Its name leads, and who has arrived (board 18)'),
  board(
    'foldedNow',
    'Read on under what is on now',
    'It folds into a line under the bar; press it to go back up (board 15)',
  ),
  board('foldedLong', 'The folded line, with a long title', 'One line, cut at its end (board 16)'),
  board(
    'foldedNext',
    'The folded line, between two items',
    'Next, its hour and how it runs (board 17)',
  ),
  board('offline', 'No connection', 'As of when; Try again brings it back (board 21)'),
  board(
    'oneDayEnded',
    'After an event of one day',
    'The planning day is back, and today’s agenda is done (board 23)',
  ),
  board('lastDayEnded', 'After the last day', 'Your events leaves it out at once (board 24)'),
  board(
    'lastDayDue',
    'After the last day, with something still due today',
    'No line that says today is done (board 25)',
  ),
  board(
    'lastDayLive',
    'After the last day, with another event still on',
    'The wedding’s row and mark stay until midnight, and nothing says today is done',
  ),
  board(
    'crowded',
    'The longest names, title and counts',
    'A title of 120 characters and more than a thousand guests',
  ),
  board('crowdedFolded', 'The same, folded', 'The name on one line and the title under it'),
  board('midnight', 'Midnight with the page open', 'The day turns 20 seconds in, in place'),
  board(
    'midnightEnded',
    'Midnight after an event',
    'Yesterday’s rows go 20 seconds in, and what is read stays put',
  ),
  board('starting', 'An event starts with the page open', 'Live 20 seconds in'),
  board('ending', 'An event ends with the page open', 'Over 20 seconds in'),
  board(
    'twoLive',
    'Two events under way',
    'The first to start leads. On a phone a row over it goes to the other in Your events (boards 26 to 30)',
  ),
  board(
    'twoLiveLong',
    'Two events under way, the other with a long name',
    'Its name whole, with Your events under it (board 31)',
  ),
  board(
    'threeLive',
    'Three events under way',
    'The row counts the other two and goes to the heading (boards 32 and 33)',
  ),
  board(
    'twoLiveOffline',
    'Two events under way, with no connection',
    'The row stays as it was last read',
  ),
  board(
    'otherEnding',
    'The other event ends with the page open',
    'Its row over Now goes 20 seconds in, and it leaves Your events',
  ),
  board(
    'leadEnding',
    'The event in Now ends with the page open',
    'The other takes its place 20 seconds in, and the row over Now goes',
  ),
  board('nextTomorrow', 'What is next is after midnight', 'Its hour is given with its day'),
  inLanguage('late', 'es', 'Running late, in Spanish'),
  inLanguage('late', 'fr', 'Running late, in French'),
  inLanguage('late', 'pt', 'Running late, in Portuguese'),
  inLanguage('twoLive', 'es', 'Two events under way, in Spanish'),
  inLanguage('twoLive', 'fr', 'Two events under way, in French'),
  inLanguage('twoLive', 'pt', 'Two events under way, in Portuguese'),
  inLanguage('threeLive', 'es', 'Three events under way, in Spanish'),
  inLanguage('threeLive', 'fr', 'Three events under way, in French'),
  inLanguage('threeLive', 'pt', 'Three events under way, in Portuguese'),
  inLanguage('planning', 'es', 'A planning day, in Spanish'),
  inLanguage('planning', 'fr', 'A planning day, in French'),
  inLanguage('planning', 'pt', 'A planning day, in Portuguese'),
];
