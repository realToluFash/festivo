import { zoneLabel } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { heldZoneName, ZONE_LISTS } from '../zoneRow/zoneRows.ts';
import { NEW_YORK, typedFor } from './NewEventModel.ts';
import { offsetAt, zonesAtStart } from './startOffsets.ts';

const at = (date: string, time: string) => ({ date, time });

describe('the event zone list at the draft start (sc-190508)', () => {
  it('names New York by its offset on the start date, not today', () => {
    expect(heldZoneName(NEW_YORK, zonesAtStart(ZONE_LISTS.en, at('2027-03-20', '14:00')))).toBe(
      'New York (UTC-04:00)',
    );
    expect(heldZoneName(NEW_YORK, zonesAtStart(ZONE_LISTS.en, at('2027-01-20', '14:00')))).toBe(
      'New York (UTC-05:00)',
    );
  });

  it('takes the start’s offset across a clock change', () => {
    expect(offsetAt(NEW_YORK, at('2027-03-14', '01:30'))).toBe('-05:00');
    expect(offsetAt(NEW_YORK, at('2027-03-14', '03:30'))).toBe('-04:00');
    expect(
      heldZoneName(NEW_YORK, zonesAtStart(ZONE_LISTS.en, typedFor('newClockChange').start)),
    ).toBe('New York (UTC-05:00)');
  });

  it('keeps the list’s own, today’s, offset with no usable start', () => {
    const blank = typedFor('newNoStart');

    expect(zonesAtStart(ZONE_LISTS.en, blank.start)).toBe(ZONE_LISTS.en);
    expect(heldZoneName(blank.timeZone, zonesAtStart(ZONE_LISTS.en, blank.start))).toBe(
      'New York (UTC-05:00)',
    );
  });

  it('gives every row its own zone’s offset, quarter hours and the far side of the date line included', () => {
    const rows = zonesAtStart(ZONE_LISTS.en, at('2027-03-20', '14:00'));
    const label = (id: string) => zoneLabel(rows.find((row) => row.id === id)!);

    expect(label('Africa/Lagos')).toBe('Lagos (UTC+01:00)');
    expect(label('Asia/Kathmandu')).toBe('Kathmandu (UTC+05:45)');
    expect(label('Pacific/Chatham')).toBe('Chatham (UTC+13:45)');
    expect(label('UTC')).toBe('UTC (UTC+00:00)');
  });
});
