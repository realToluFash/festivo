import { describe, expect, it } from 'vitest';

import {
  type DeliveredDraft,
  type DraftValues,
  draftAccepted,
  draftCallToName,
  draftCost,
  draftDelivered,
  draftDismissed,
  draftEdited,
  draftFor,
  draftStarted,
  draftStillProposed,
  proposalsOf,
} from './enquiryDraft.ts';

const ZONES = ['Africa/Lagos', 'Europe/Lisbon'];

const FILLED: DraftValues = {
  name: 'Ada Okafor · Wedding',
  type: 'wedding',
  host: 'Ada Okafor',
  start: { date: '2027-06-12', time: '' },
  end: { date: '2027-06-12', time: '' },
  venueName: 'Lagos',
  timeZone: 'Africa/Lagos',
};

const part = (field: string, value: string, noteId = '', quote = '') => ({
  field,
  value,
  noteId,
  writtenAt: noteId === '' ? '' : '2027-01-09T09:00:00+00:00',
  quote,
});

const ADA: DeliveredDraft = {
  callId: 'call-1',
  notesRead: 5,
  notesNotRead: 2,
  stillToSettle: ['when the dinner ends'],
  parts: [
    part('startsAt', '2027-06-19T14:00', 'n7', 'moved it to the 19th'),
    part('endsAt', '2027-06-19', 'n7', 'moved it to the 19th'),
    part('venueName', 'Civic Centre', 'n5', 'the Civic Centre'),
    part('type', 'wedding'),
    part('timeZone', 'Mars/Olympus'),
    part('budget', '5,000,000'),
  ],
};

function drafted(state = draftFor(FILLED), now = FILLED, draft = ADA) {
  return draftDelivered(draftStarted(state), now, draft, ZONES);
}

describe('Draft with the assistant on New event from an enquiry (sc-31233)', () => {
  it('shows only what the form offers and does not hold already', () => {
    expect(proposalsOf(ADA.parts, FILLED, ZONES).map((one) => one.field)).toEqual([
      'start',
      'end',
      'venueName',
    ]);
  });

  it('carries the end with a proposed start past it, as New event does, rather than dropping the start', () => {
    const later = [part('startsAt', '2027-06-19', 'n7', 'moved it to the 19th')];
    const timed: DraftValues = {
      ...FILLED,
      start: { date: '2027-06-12', time: '14:00' },
      end: { date: '2027-06-12', time: '18:00' },
    };

    expect(proposalsOf(later, FILLED, ZONES).map(({ field, value }) => [field, value])).toEqual([
      ['start', { date: '2027-06-19', time: '' }],
      ['end', { date: '2027-06-19', time: '' }],
    ]);
    expect(
      proposalsOf([part('startsAt', '2027-06-12T20:00', 'n8', 'starts at 8')], timed, ZONES).map(
        ({ field, value }) => [field, value],
      ),
    ).toEqual([
      ['start', { date: '2027-06-12', time: '20:00' }],
      ['end', { date: '2027-06-13', time: '00:00' }],
    ]);
  });

  it('fills each proposed field and marks it, with where it came from', () => {
    const { state, values } = drafted();

    expect(values.start).toEqual({ date: '2027-06-19', time: '14:00' });
    expect(values.end).toEqual({ date: '2027-06-19', time: '' });
    expect(draftStillProposed(state)).toEqual(['start', 'end', 'venueName']);
    expect(state.proposals.venueName?.source).toEqual({
      noteId: 'n5',
      writtenAt: '2027-01-09T09:00:00+00:00',
      quote: 'the Civic Centre',
    });
    expect([state.notesRead, state.notesNotRead, state.proposedCount]).toEqual([5, 2, 3]);
  });

  it('puts back what the enquiry filled on Dismiss, and keeps the proposal on Accept', () => {
    const { state } = drafted();
    const gone = draftDismissed(draftAccepted(state, 'venueName'), 'start');

    expect(gone.value).toEqual({ date: '2027-06-12', time: '' });
    expect(draftStillProposed(gone.state)).toEqual(['end']);
    expect(gone.state.marks.venueName).toBe('accepted');
  });

  it('keeps what the person typed while the draft was out', () => {
    const typing = draftEdited(draftStarted(draftFor(FILLED)), 'venueName');
    const now = { ...FILLED, venueName: 'Eko Hotel' };
    const { state, values } = draftDelivered(typing, now, ADA, ZONES);

    expect(values.venueName).toBe('Eko Hotel');
    expect(state.marks.venueName).toBe('edited');
  });

  it('changes on Draft again only what is still proposed, dismissed or untouched', () => {
    const first = drafted();
    const accepted = draftAccepted(first.state, 'venueName');
    const edited = draftEdited(accepted, 'end');
    const now = { ...first.values, end: { date: '2027-06-20', time: '' } };
    const again = drafted(edited, now, {
      ...ADA,
      callId: 'call-2',
      parts: [
        part('startsAt', '2027-06-26T15:00', 'n8', 'the 26th'),
        part('venueName', 'Eko Hotel', 'n8', 'Eko'),
        part('endsAt', '2027-06-26', 'n8', 'the 26th'),
      ],
    });

    expect(again.values.start).toEqual({ date: '2027-06-26', time: '15:00' });
    expect(again.values.venueName).toBe('Civic Centre');
    expect(again.values.end).toEqual({ date: '2027-06-20', time: '' });
    expect(draftCallToName(again.state)).toBe('call-2');
  });

  it('names the draft on Create event only while a saved field holds its proposal unedited', () => {
    const { state } = drafted();

    expect(draftCallToName(state)).toBe('call-1');
    expect(draftCallToName(draftAccepted(state, 'end'))).toBe('call-1');

    let changed = draftDismissed(state, 'start').state;
    changed = draftEdited(changed, 'end');
    changed = draftDismissed(changed, 'venueName').state;
    expect(draftCallToName(changed)).toBeNull();
    expect(draftCallToName(draftFor(FILLED))).toBeNull();
  });

  it('words the cost from the included drafts, then credits, and none with no cap', () => {
    const allowance = { on: true, creditsPerDraft: 13, creditsLeft: 240 };

    expect(draftCost({ ...allowance, includedLeft: 12, includedTotal: 100 })).toEqual({
      kind: 'included',
      left: 12,
      total: 100,
    });
    expect(draftCost({ ...allowance, includedLeft: 0, includedTotal: 100 })).toEqual({
      kind: 'credits',
      credits: 13,
      left: 240,
    });
    expect(
      draftCost({ ...allowance, includedLeft: 'unlimited', includedTotal: 'unlimited' }),
    ).toBeNull();
  });
});
