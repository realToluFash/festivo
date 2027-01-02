import { type Door, doorHref, stagesHref } from './overviewStagesRules.ts';
import { whosHereStateHref } from './overviewStagesWhosHere.ts';

export interface OverviewStagesBoard {
  title: string;
  what: string;
  href: string;
}

const PAGE: Record<Door, string> = {
  people: 'Guests, hosts and team',
  about: 'About this event',
  settings: 'Event settings',
};

const SETTINGS_IN = [
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['pt', 'Portuguese'],
] as const;

const DOORS: readonly Door[] = ['people', 'about', 'settings'];

export const OVERVIEW_STAGES_BOARDS: readonly OverviewStagesBoard[] = [
  {
    title: 'Setting up',
    what: 'A draft with nothing missing: Ready to go live, what can wait, and Make live, which moves this draft to Planning; its name is held under the bar while 240 points of the page still scroll in view (boards 1, 6, 10, 111 and 115)',
    href: stagesHref('setup'),
  },
  {
    title: 'Setting up, with no host yet',
    what: 'Hosts under Needed to go live and Add a host as the card’s button; saving a host brings Make live (boards 23, 39 and 55)',
    href: stagesHref('setupNoHost'),
  },
  {
    title: 'Setting up, the end has passed',
    what: 'Dates is a step again with the app’s sentence and Change dates; saving dates still to come clears it (boards 68, 69 and 70)',
    href: stagesHref('setupEnded'),
  },
  {
    title: 'Setting up, the end has passed and no host yet',
    what: 'Dates first with the card’s one button, Hosts a row of its own; each is cleared on its own (boards 71, 72 and 73)',
    href: stagesHref('setupEndedNoHost'),
  },
  {
    title: 'Setting up, the end has passed, for a member who can view',
    what: 'The rows are read, not pressed: no Change dates, no Make live and no Budget (boards 74, 75 and 76)',
    href: stagesHref('setupEndedView'),
  },
  {
    title: 'Make live, the end passed meanwhile',
    what: 'The question has closed on Setting up as it is now, with Needed to go live in view and focused, the app’s sentence and Change dates (board 135)',
    href: stagesHref('setupEndedAsked'),
  },
  {
    title: 'Setting up, a second wedding on the same dates',
    what: 'Adaeze & Tobe’s draft; Events lists Adaeze & Tunde’s beside it, so each can be opened, left and opened again',
    href: stagesHref('setupTobe'),
  },
  {
    title: 'Setting up, a name with a word wider than its line',
    what: 'A made-up name. At the largest text a tall phone holds the line, and the long word alone breaks inside (board 116)',
    href: stagesHref('setupLongWord'),
  },
  {
    title: 'Setting up, the name kept while 240 points are left',
    what: 'In a window 360 by 564, at 200% text on a phone left at its ordinary size: 240 points of the page, or one more, are left under the name, so it is held as the page scrolls (board 108)',
    href: stagesHref('setupNameKept'),
  },
  {
    title: 'Setting up, the name let go below 240 points',
    what: 'In a window 2 points shorter: 238 or 239 would be left, so the name scrolls away with the cover and is read again at the top (boards 109 and 110)',
    href: stagesHref('setupNameGoes'),
  },
  {
    title: 'Make live, the question',
    what: 'Make live filled and first, Not yet under it; no press counts until the question has settled with focus on its title. At the largest text it scrolls on a phone and widens on an iPad until all of it is in view (boards 117, 118, 119, 120, 123 and 124)',
    href: stagesHref('makeLive'),
  },
  {
    title: 'Make live, the question at its end',
    what: 'At the largest text on a small iPhone: both buttons whole and the shade gone (board 121)',
    href: stagesHref('makeLive', true),
  },
  {
    title: 'Make live, at 200% on a 360 by 640 phone',
    what: 'On a phone, in a window of that size: Make live is under the faded edge, and a press or a drag there shows the end and starts nothing (board 122)',
    href: stagesHref('makeLive200'),
  },
  {
    title: 'Make live, at 200%, at its end',
    what: 'Both buttons whole; a new press makes the event live (board 131)',
    href: stagesHref('makeLive200', true),
  },
  {
    title: 'Make live, a word wider than the line',
    what: 'At the largest text the title steps down to keep the word whole; the sentence keeps the chosen size (board 128)',
    href: stagesHref('makeLiveLongWord'),
  },
  {
    title: 'Make live, being made live',
    what: 'The turning mark where Make live was, nothing moved; no button, Back or Escape answers. It stays for eight seconds, then the event is live (board 125)',
    href: stagesHref('makeLiveMaking200'),
  },
  {
    title: 'Make live, a first try that fails',
    what: 'Press Make live: the app’s line comes over the buttons, which stay where they were. A new press makes the event live',
    href: stagesHref('makeLiveFails'),
  },
  {
    title: 'Make live, not made live',
    what: 'At 200% on a 360 by 640 phone, as a failed try leaves it (board 126)',
    href: stagesHref('makeLiveFailed200'),
  },
  {
    title: 'Make live, renamed while it is asked',
    what: 'Press Make live: it stays a draft, and the question is back at its top with the new name. A new press makes it live',
    href: stagesHref('makeLiveRenames'),
  },
  {
    title: 'Make live, renamed meanwhile',
    what: 'At 200% on a 360 by 640 phone, back at its top with the new name (board 133)',
    href: stagesHref('makeLiveRenamed200'),
  },
  {
    title: 'Make live, made live by somebody else while it is asked',
    what: 'Press Make live: the app’s message comes in its place, with Close alone, over the live page',
    href: stagesHref('makeLiveTaken'),
  },
  {
    title: 'Make live, made live by somebody else',
    what: 'The app’s message over the live page; Close shows it (board 129)',
    href: stagesHref('makeLiveByOther'),
  },
  {
    title: 'Make live, made live by somebody else, at 200%',
    what: 'The same message on a 360 by 640 phone (board 130)',
    href: stagesHref('makeLiveByOther200'),
  },
  {
    title: 'Make live, its last host removed while it is asked',
    what: 'Press Make live: the question closes on Setting up as it is now, with Needed to go live in view and focused and nothing more said',
    href: stagesHref('makeLiveHostGoes'),
  },
  {
    title: 'Make live, the last host removed meanwhile',
    what: 'Setting up as the question leaves it: No hosts yet, and Add a host (board 134)',
    href: stagesHref('makeLiveHostGone'),
  },
  {
    title: 'Make live, its end passes while it is asked',
    what: 'Press Make live: the question closes on Setting up as it is now, with the app’s sentence and Change dates',
    href: stagesHref('makeLiveEnds'),
  },
  {
    title: 'Planning',
    what: 'Messages, the one warning, which opens Reply by, and the two tasks finished on the web (boards 2, 7 and 11)',
    href: stagesHref('planning'),
  },
  {
    title: 'Planning, scrolled to the end',
    what: 'On a phone the event’s name and where it stands stay under the bar; This event is the last card (board 3)',
    href: stagesHref('planning', true),
  },
  {
    title: 'Planning, with the dates in order',
    what: 'Replies close on Sun 1 Nov, so there is no warning and the heading’s number is 3 (boards 24, 40 and 56)',
    href: stagesHref('planningInOrder'),
  },
  {
    title: 'Planning, a warning that is only read',
    what: 'A sample reader who can act on the dates and cannot edit the event: the warning has no arrow and is not pressed (boards 62, 63 and 64)',
    href: stagesHref('planningStatic'),
  },
  {
    title: 'Planning, nobody invited yet',
    what: 'The ready draft made live, with 156 on the list: Send invitations is first in Needs you, read and not pressed; no Coming and no No reply; Guests says who is on the list (boards 84, 86 and 87)',
    href: stagesHref('planningUnsent'),
  },
  {
    title: 'Planning, nobody invited yet, scrolled to the end',
    what: 'On a phone the line under the bar reads Live · In 54 days; This event is the last card (board 85)',
    href: stagesHref('planningUnsent', true),
  },
  {
    title: 'Planning, nobody invited yet, for a member who can view',
    what: 'The same event for a member who cannot send invitations: no row, Nothing needs you, and Guests still says who is on the list',
    href: stagesHref('planningUnsentView'),
  },
  {
    title: 'On the day',
    what: 'Three kinds of four with Show all 4, Cover beside the station, Now and Next, Service (boards 4, 8 and 12). With the device’s text at its largest size Show all 4 goes under its heading, Cover under its row, Now and Next take a line each, and Assistant is its mark alone (boards 97, 98 and 99)',
    href: stagesHref('day'),
  },
  {
    title: 'On the day, scrolled to the end',
    what: 'Service, the one date still to come and This event (board 5)',
    href: stagesHref('day', true),
  },
  {
    title: 'On the day, the whole list open',
    what: 'Show all 4 pressed: the fourth kind is under the three and the heading is the plain number (boards 25, 41 and 57)',
    href: stagesHref('dayAll'),
  },
  {
    title: 'On the day, offline',
    what: 'The band with the time of the last figures; Cover is off, with the app’s sentence under its row (boards 9, 28 and 44)',
    href: stagesHref('dayOffline'),
  },
  {
    title: 'On the day, Cover open and the connection lost',
    what: 'Cover’s sheet is open on Bar with Ifeoma Nduka chosen; its button is off under the app’s sentence, a row can still be chosen and nothing is kept to send later (boards 81, 82 and 83)',
    href: stagesHref('dayCoverOffline'),
  },
  {
    title: 'On the day, after Bar is covered',
    what: 'The station’s row has gone and the dark bar has Undo, which puts Ifeoma Nduka back on no station (boards 13, 29 and 45). With the device’s text at its largest size, Undo and Close take a row under the sentence (board 100)',
    href: stagesHref('dayCovered'),
  },
  {
    title: 'On the day, an Undo that came too late',
    what: 'The bar says the latest move stands, with a warning’s mark and no Undo (boards 65, 66 and 67)',
    href: stagesHref('dayUndoLate'),
  },
  {
    title: 'On the day, Undo after somebody else moved the same person',
    what: 'It opens as after Bar is covered; press Undo and it is refused, with the page as it now stands',
    href: stagesHref('dayUndoStale'),
  },
  {
    title: 'On the day, Undo after the station they led has a new lead',
    what: 'Bisi Okon, who led Hot kitchen, is on Bar; press Undo and it is refused, so the move stands',
    href: stagesHref('dayUndoNewLead'),
  },
  {
    title: 'On the day, an item with no length',
    what: 'Welcome drinks has no length set, so Now says nothing of the time left (boards 26, 42 and 58)',
    href: stagesHref('dayNoLength'),
  },
  {
    title: 'On the day, during dinner',
    what: '21:20, mains fired at 21:09. Floor opens Service for this dinner, with its open request under Alerts; Needs you stays one row (boards 27, 43 and 59)',
    href: stagesHref('dayMeal'),
  },
  {
    title: 'On the day, two people with one name',
    what: 'Ngozi Eze (Bartender) is due on Bar; Ngozi Eze (Waiter) is still counted with those not here yet. Each mention adds the job, in brackets on screen and after a comma aloud (boards 94, 95 and 96)',
    href: stagesHref('daySameName'),
  },
  {
    title: 'On the day, two people with one name and one job in the Cover sheet',
    what: 'Two waiters named Wale Akande are here on different stations; Cover, its button and the Undo message name each with the job and the station, and move and put back only the one chosen',
    href: stagesHref('dayCoverNames'),
  },
  {
    title: 'On the day, two people with one name, job and station',
    what: 'Two waiters named Wale Akande are both on Main hall, so each is person 1 of 2 or person 2 of 2, in roster order, wherever they are named',
    href: stagesHref('daySameAll'),
  },
  {
    title: 'On the day, Cover open with the station’s only lead chosen',
    what: 'Bisi Okon is alone on Hot kitchen and leads it. Chosen for Bar, the panel says what the move does to both stations: Hot kitchen is left Unstaffed, no lead (boards 88, 89 and 90)',
    href: stagesHref('dayCoverLead'),
  },
  {
    title: 'On the day, after a move left a station empty',
    what: 'Bisi Okon is on Bar. Hot kitchen is first in Needs you with who was moved off it and when, No lead, and Cover; the count stays four. Undo puts Bisi Okon back; covering Hot kitchen with somebody here clears it (boards 91, 92 and 93)',
    href: stagesHref('dayVacated'),
  },
  {
    title: 'Who’s here, after a move left a station empty',
    what: 'The same roster on Who’s here. A phone opens on Stations: Hot kitchen is Unstaffed, 0 of 1 here, with who was moved off it and when, No lead, and Cover. An iPad has the people beside the stations, or one of the two behind a switch when it is upright. Cover and Undo work as on the Overview, and the Overview shows the same when it is opened again (boards 101, 102 and 103)',
    href: whosHereStateHref('dayVacated'),
  },
  {
    title: 'Who’s here, before any move',
    what: 'Bar is Unstaffed, 0 of 1 here, with Ngozi Eze and how late; Cover opens the Overview’s panel',
    href: whosHereStateHref('day'),
  },
  {
    title: 'Who’s here, offline',
    what: 'Not live, when it was last updated and Reconnecting, in place of Live; every Cover is off with the no-connection mark, and the app’s sentence is under it. Go back online with the Overview’s Try again',
    href: whosHereStateHref('dayOffline'),
  },
  {
    title: 'Who’s here, two people of one name',
    what: 'Ngozi Eze (Bartender) is due on Bar and Ngozi Eze (Waiter) on Main hall, which is Partially staffed, 2 of 3 here',
    href: whosHereStateHref('daySameName'),
  },
  {
    title: 'Who’s here, two people of one name and one job',
    what: 'Wale Akande (Waiter, Main hall) and Wale Akande (Waiter, Garden room) under their stations',
    href: whosHereStateHref('dayCoverNames'),
  },
  {
    title: 'Who’s here, two people of one name, one job and one station',
    what: 'Main hall opened names Wale Akande (Waiter, person 1 of 2) and Wale Akande (Waiter, person 2 of 2)',
    href: whosHereStateHref('daySameAll'),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, People',
    what: 'Set the iPad’s text to an accessibility size first. One pane at a time behind People and Stations, whichever way up the iPad is; the bar keeps Hours worked and Someone’s at the door on as many rows as they need, and the four filters stand four, two or one to a row as they fit (screens 138, 142, 143 and 145)',
    href: whosHereStateHref('day', { view: 'people' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, Ngozi Eze’s actions',
    what: 'The same page scrolled until Call and Cover are clear of the fade. While the fade is over any part of them they take no press, and a drag there scrolls (screen 139)',
    href: whosHereStateHref('day', { view: 'people', at: 'cover' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, Stations',
    what: 'Bar with nobody on it, and Cover under its words (screens 140 and 144)',
    href: whosHereStateHref('day', { view: 'stations' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, offline',
    what: 'Not live under the title; Cover is off with its reason beside it, or under it where both do not fit on one row (screen 141)',
    href: whosHereStateHref('dayOffline', { view: 'stations' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, a longer name',
    what: 'Adesewa Oluwadamilola Adeyemi-Balogun is late, the name whole beside its initials (screen 146)',
    href: whosHereStateHref('dayLongLate', { view: 'people' }),
  },
  {
    title: 'Who’s here in a narrow window of an iPad, at the accessibility text sizes',
    what: 'The page in a window 507 points wide, as beside another app: Staff and the event’s name stay in the bar, and the two actions lead the page and scroll away with it (screen 147). On a phone it is the phone’s page',
    href: whosHereStateHref('dayNarrow', { view: 'people' }),
  },
  {
    title: 'Who’s here in a narrow window of an iPad, Ngozi Eze’s actions',
    what: 'The narrow window scrolled until Call and Cover are clear of the fade, with the two actions gone from view (screen 148)',
    href: whosHereStateHref('dayNarrow', { view: 'people', at: 'cover' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, Cover open',
    what: 'Cover takes the whole window, with Cancel where the bar stood and Ifeoma Nduka chosen. Below those sizes it opens beside the roster as before (screen 149)',
    href: whosHereStateHref('dayCoverOpen', { view: 'people' }),
  },
  {
    title: 'Who’s here on an iPad at the accessibility text sizes, the end of Cover',
    what: 'The longer name chosen: what the move does to both stations, then the move, at the end of the same scroll (screens 150 and 151)',
    href: whosHereStateHref('dayCoverLong', { view: 'people', at: 'end' }),
  },
  {
    title: 'Who’s here in a narrow window of an iPad, the connection lost in Cover',
    what: 'Not live and when it was last updated, above Everyone else here; the person stays chosen and both stations still say what the move would do; the move is off, with Needs a connection to move anyone under it (screen 175)',
    href: whosHereStateHref('dayNarrowCoverOffline', { view: 'people', at: 'end' }),
  },
  {
    title: 'On the day, a station left empty and an Undo that came too late',
    what: 'It opens as after the move; somebody else has since moved Bisi Okon again, so Undo is refused, Hot kitchen stays empty and Bar is empty again: Nobody on 2 stations, still one kind',
    href: stagesHref('dayVacatedStale'),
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
    title: 'On the day, five kinds',
    what: 'A message is waiting too, so Show all 5 opens the fourth and fifth kinds',
    href: stagesHref('dayFiveKinds'),
  },
  {
    title: 'On the day, for a reader without Seating',
    what: 'Three kinds are theirs to open, so all three show and there is no Show all',
    href: stagesHref('dayThreeKinds'),
  },
  {
    title: 'On the day, a large event with more wrong',
    what: 'One row a kind, three at most; Show all 4 opens the rest in the card (boards 14, 30 and 46)',
    href: stagesHref('dayLarge'),
  },
  {
    title: 'On the day, nothing wrong',
    what: 'Nothing needs you (boards 15, 31 and 47)',
    href: stagesHref('dayCalm'),
  },
  {
    title: 'On the day, a small event',
    what: 'No run of show, no staff and no seating, so Arrived is the one figure (boards 16, 32 and 48)',
    href: stagesHref('small'),
  },
  {
    title: 'After the event',
    what: 'Arrived to read only, a thank-you, how service went, hours worked and Duplicate (boards 17, 33 and 49)',
    href: stagesHref('finished'),
  },
  {
    title: 'Planning, for a member who can view',
    what: 'No budget and nothing to do (boards 18, 34 and 50)',
    href: stagesHref('canView'),
  },
  {
    title: 'A long name, with larger text',
    what: 'Text at 135% or your own size if larger; the whole name, and the figures as rows (boards 19, 35, 51, 107, 112, 113 and 114)',
    href: stagesHref('longName'),
  },
  {
    title: 'A long name, with larger text, at the end',
    what: 'On a phone the whole name stays under the bar where it leaves room; This event is the last card (boards 60 and 61)',
    href: stagesHref('longName', true),
  },
  {
    title: 'Loading',
    what: 'The bars with shapes of what is coming, read out as Loading the event (boards 20, 36 and 52)',
    href: stagesHref('loading'),
  },
  {
    title: 'The event did not load',
    what: 'No figure is shown as zero; Try again opens Planning (boards 21, 37 and 53)',
    href: stagesHref('failed'),
  },
  {
    title: 'One part did not load',
    what: 'The messages failed and the rest of Planning stands, with no number in the heading (boards 22, 38 and 54)',
    href: stagesHref('partFailed'),
  },
  {
    title: 'Event settings, for another member of the same wedding',
    what: 'Opened after the wedding on the day: Guests can write is as the visit left it for the event, Mute this event is this member’s own. A page’s link keeps the visit; only a state’s own link starts it again',
    href: doorHref('settings', 'dayThreeKinds'),
  },
  ...SETTINGS_IN.flatMap(([language, name]) => [
    {
      title: `Event settings in ${name}, from Planning`,
      what: 'Each switch has its short line, its state in words and a tip with all that it does',
      href: doorHref('settings', 'planning', null, language),
    },
    {
      title: `Event settings in ${name}, on the day`,
      what: 'The same page with End now in place of Call off',
      href: doorHref('settings', 'day', null, language),
    },
  ]),
  ...DOORS.flatMap((door) => [
    {
      title: `${PAGE[door]}, from Planning`,
      what: 'The page behind This event, for the wedding with its venue, reply date and hosts',
      href: doorHref(door, 'planning'),
    },
    {
      title: `${PAGE[door]}, from the draft`,
      what: 'The same page for the draft, which has no venue and no reply date yet',
      href: doorHref(door, 'setup'),
    },
  ]),
];
