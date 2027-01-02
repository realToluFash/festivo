import { describe, expect, it } from 'vitest';

import { EDIT_PART_BOARDS } from '../editPart/EditPartBoards.ts';
import { NEW_EVENT_BOARDS } from '../newEvent/NewEventBoards.ts';
import { eventStateOf, listStateOf } from './EventsModel.ts';
import { movedEvent, movedNewEvent } from './movedLabels.ts';

const HREFS: readonly string[] = [...NEW_EVENT_BOARDS, ...EDIT_PART_BOARDS].map(({ href }) => href);

describe('the links sc-190508 had on the older screens', () => {
  it.each(['newLagos', 'newAden', 'newZoneUnlisted', 'newNewYorkZone', 'newNoStartZone'])(
    'open the new form: %s',
    (state) => {
      expect(HREFS).toContain(movedNewEvent(state));
      expect(listStateOf(state)).toBeNull();
    },
  );

  it.each(['lagos', 'lagosDates', 'lagosCurrency', 'zoneUnlisted', 'currencyNoMatch'])(
    'open the event’s form: %s',
    (state) => {
      expect(HREFS).toContain(movedEvent(state, undefined));
      expect(eventStateOf(state)).toBeNull();
    },
  );

  it('leave every other state, and an area’s own, where it was', () => {
    expect([movedNewEvent('newZone'), movedNewEvent(undefined), movedNewEvent('toString')]).toEqual(
      [null, null, null],
    );
    expect([movedEvent('dates', undefined), movedEvent('lagos', 'messages')]).toEqual([null, null]);
  });
});
