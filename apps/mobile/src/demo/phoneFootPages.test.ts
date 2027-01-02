import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

const source = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

it.each([
  'OfflineBandBox.tsx',
  'addingGuests/AddingGuestsFilled.tsx',
  'addingGuests/AddingGuestsParts.tsx',
  'automaticMessages/AutomaticCard.tsx',
  'automaticMessages/AutomaticParts.tsx',
  'automaticMessages/AutomaticSummary.tsx',
  'automaticMessages/AutomaticTimeline.tsx',
  'FirstEventCard.tsx',
  'budgetPage/BudgetPageMark.tsx',
  'budgetPage/BudgetPageParts.tsx',
  'budgetPage/BudgetPageReminder.tsx',
  'calendar/CalendarParts.tsx',
  'calendar/CalendarRow.tsx',
  'calendar/CalendarTools.tsx',
  'calendar/CalendarWeek.tsx',
  'coverEditor/CoverEditorKit.tsx',
  'eventsHome/EventsCard.tsx',
  'eventsHome/EventsFilter.tsx',
  'eventsHome/EventsHead.tsx',
  'eventsHome/EventsParts.tsx',
  'eventsHome/EventsRows.tsx',
  'guestList/GuestListParts.tsx',
  'guestList/GuestListPhone.tsx',
  'guestPage/GuestPageParts.tsx',
  'overviewStages/StageCards.tsx',
  'overviewStages/StageDoors.tsx',
  'seatingRoom/SeatingRoomParts.tsx',
  'seatingRoom/SeatingRoomPlaces.tsx',
  'seatingRoom/SeatingRoomTray.tsx',
  'todayHome/HomeEvents.tsx',
  'todayHome/HomeNeeds.tsx',
  'todayHome/HomeNow.tsx',
  'todayHome/HomeParts.tsx',
  'todayHome/HomeWeek.tsx',
  'writeToGuests/WriteList.tsx',
  'writeToGuests/WriteParts.tsx',
])('has every row a phone’s page presses known at its foot (sc-190505): %s', (file) => {
  const [, bare = ''] = /import \{([^}]*)\} from 'react-native';/u.exec(source(file)) ?? [];

  expect(bare).not.toMatch(/\bPressable\b/u);
  expect(source(file)).toMatch(
    /import \{[^}]*\bPressable\b[^}]*\} from '\.\.?\/pressedRow\.tsx';/u,
  );
});

it.each([
  'automaticMessages/AutomaticCard.tsx',
  'automaticMessages/AutomaticParts.tsx',
  'eventsHome/EventsRows.tsx',
  'overviewStages/StageCards.tsx',
  'seatingRoom/SeatingRoomNobody.tsx',
  'seatingRoom/SeatingRoomParts.tsx',
  'seatingRoom/SeatingRoomTray.tsx',
])('has the words beside what is pressed come into sight with it (sc-190505): %s', (file) => {
  expect(source(file)).toMatch(/(?:ref=\{|const whole = )useWholeRow\(\w*\)/u);
});

it.each(['TopBars.tsx', 'events/EventFrame.tsx'])(
  'lets what falls between the tabs through to such a page (sc-190505): %s',
  (file) => {
    const bar = source(file);

    expect(bar).toContain('const goesOn = useTouchesGoOn();');
    expect(bar).toContain("pointerEvents={goesOn ? 'box-none' : 'auto'}");
  },
);
