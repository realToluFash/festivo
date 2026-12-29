import { ApiError } from '@soirely/api-client';
import { type Translate, limitRefusalOf, sayPlanFixedElsewhere } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  type DuplicatesEvents,
  answeredRun,
  backToOriginal,
  copyHref,
  copyLists,
  createdLine,
  guestsToCopy,
  duplicateEvent,
  duplicateRunOf,
  pickedRun,
  startsAfter,
} from './eventDuplicate.ts';

const t: Translate = (key: string) => key;

function recording(answer: { id: string } | Error): DuplicatesEvents & { sent: unknown[][] } {
  const sent: unknown[][] = [];

  return {
    sent,
    duplicateEvent: (...args: unknown[]) => {
      sent.push(args);

      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    duplicateEventWithGuests: () => Promise.reject(new Error('not used')),
  };
}

describe('duplicateEvent', () => {
  it('sends nothing with no start, and asks for it from the date', async () => {
    const client = recording({ id: 'evt_2' });

    expect(await duplicateEvent(client, 'evt_1', '', '', t)).toEqual({
      kind: 'refused',
      message: 'eventDuplicate.startMissing',
      focus: 'date',
    });
    expect(client.sent).toEqual([]);
  });

  it('sends nothing with a date and no time, and asks for the time', async () => {
    const client = recording({ id: 'evt_2' });

    expect(await duplicateEvent(client, 'evt_1', '2027-05-15', '', t)).toEqual({
      kind: 'refused',
      message: 'eventDuplicate.timeMissing',
      focus: 'time',
    });
    expect(client.sent).toEqual([]);
  });

  it('sends the start on the clock and lands on the copy, knowing its original', async () => {
    const client = recording({ id: 'evt_2' });

    expect(await duplicateEvent(client, 'evt_1', '2027-05-15', '16:00', t)).toEqual({
      kind: 'created',
      href: '/events/evt_2?from=evt_1',
      copied: null,
    });
    expect(client.sent).toEqual([['evt_1', '2027-05-15T16:00']]);
  });

  it("shows the API's refusal of the start in its words", async () => {
    const refused = new ApiError({
      type: 'https://soirely.com/errors/validation_failed',
      title: 'Validation failed',
      status: 422,
      violations: [{ propertyPath: 'startsAt', message: 'Not a start.', code: 'invalid' }],
    });

    expect(await duplicateEvent(recording(refused), 'evt_1', '2027-05-15', '16:00', t)).toEqual({
      kind: 'refused',
      message: 'Not a start.',
      focus: 'date',
    });
  });

  it('fails anything else, so the start stays chosen for another try', async () => {
    expect(
      await duplicateEvent(recording(new Error('offline')), 'evt_1', '2027-05-15', '16:00', t),
    ).toEqual({ kind: 'failed' });
  });
});

describe('answeredRun (sc-48601)', () => {
  const run = duplicateRunOf({ date: '2027-05-15', time: '16:00' });

  it('opens duplicateStartsRefused on a 422 under startsAt, its message under Starts with focus on the date', async () => {
    const refused = new ApiError({
      type: 'https://soirely.com/errors/validation_failed',
      title: 'Validation failed',
      status: 422,
      violations: [
        {
          propertyPath: 'startsAt',
          message: 'Enter a date and a time with no time zone offset.',
          code: 'invalid',
        },
      ],
    });
    const answer = await duplicateEvent(recording(refused), 'evt_1', '2027-05-15', '16:00', t);

    expect(answeredRun({ ...run, status: 'creating' }, answer)).toEqual({
      ...run,
      error: 'Enter a date and a time with no time zone offset.',
      focus: 'date',
    });
  });

  it('opens duplicateStartsBlank on a start left empty, with focus on the empty half', async () => {
    const answer = await duplicateEvent(recording({ id: 'evt_2' }), 'evt_1', '2027-05-15', '', t);

    expect(answeredRun(run, answer)).toEqual({
      ...run,
      error: 'eventDuplicate.timeMissing',
      focus: 'time',
    });
  });

  it('opens duplicateNotCreated on any other failure, and duplicateCreated once made', () => {
    expect(answeredRun(run, { kind: 'failed' }).status).toBe('failed');
    expect(answeredRun(run, { kind: 'created', href: '/events/evt_2', copied: null }).status).toBe(
      'created',
    );
  });
});

describe('pickedRun', () => {
  const refused = {
    ...duplicateRunOf({ date: '', time: '' }),
    error: 'Choose',
    focus: 'date' as const,
  };

  it('keeps the error until both halves are chosen', () => {
    expect(pickedRun(refused, { date: '2027-05-15', time: '' }).error).toBe('Choose');
    expect(pickedRun(refused, { date: '2027-05-15', time: '16:00' })).toEqual(
      duplicateRunOf({ date: '2027-05-15', time: '16:00' }),
    );
  });

  it('changes nothing while Create draft sends', () => {
    const sending = { ...refused, status: 'creating' as const };

    expect(pickedRun(sending, { date: '2027-05-15', time: '16:00' })).toBe(sending);
  });
});

describe('startsAfter', () => {
  it('starts the copy a year on, on the same weekday and time', () => {
    expect(startsAfter({ date: '2026-11-06', time: '15:00' })).toEqual({
      date: '2027-11-05',
      time: '15:00',
    });
  });
});

describe('copyHref', () => {
  it('escapes both ids', () => {
    expect(copyHref('a/b', 'c&d')).toBe('/events/a%2Fb?from=c%26d');
  });
});

describe('backToOriginal', () => {
  it("goes to the original from the copy's own page", () => {
    expect(backToOriginal('evt_2', 'evt_2', 'evt_1')).toBe('evt_1');
  });

  it.each([
    ['opened any other way', 'evt_2', 'evt_2', undefined],
    ['another row chosen beside it', 'evt_2', 'evt_3', 'evt_1'],
    ['the list in front', 'evt_2', null, 'evt_1'],
    ['not opened by a link', null, 'evt_2', 'evt_1'],
  ])('goes to the list with %s', (_case, linked, open, from) => {
    expect(backToOriginal(linked, open, from)).toBeNull();
  });
});

describe('Also copy the guest list (sc-101394)', () => {
  const HOST = { permissions: ['events.create', 'guests.manage'] };

  it('shows only with a guest on the list, Create events and guests.manage', () => {
    expect(guestsToCopy(128, HOST)).toBe(128);
    expect(guestsToCopy(0, HOST)).toBeNull();
    expect(guestsToCopy(128, { permissions: ['events.create'] })).toBeNull();
    expect(guestsToCopy(128, { permissions: ['guests.manage'] })).toBeNull();
  });

  it('leaves the lists as today unticked, and swaps Guests and Replies when ticked', () => {
    expect(copyLists(false, 3, t).notCopied).toEqual([
      'eventDuplicate.notCopiedHosts',
      'eventDuplicate.notCopiedGuests',
      'eventDuplicate.notCopiedReplies',
      'eventDuplicate.notCopiedHappened',
    ]);
    expect(copyLists(true, 3, t).notCopied).toEqual([
      'eventDuplicate.notCopiedHosts',
      'eventDuplicate.notCopiedHappened',
      'eventDuplicate.notCopiedGuestList',
    ]);
    expect(copyLists(true, 3, t).copied.at(-1)).toBe('eventDuplicate.copiedGuests');
    expect(copyLists(false, 3, t).copied).toHaveLength(7);
  });

  it('says the count the API copied after the app’s own line', () => {
    expect(createdLine(null, t)).toBe('eventDuplicate.created');
    expect(createdLine(5, t)).toBe('eventDuplicate.created eventDuplicate.guestsCopied');
  });

  it('copies with the guests when ticked, and without when not', async () => {
    const sent: string[] = [];
    const client: DuplicatesEvents = {
      duplicateEvent: () => {
        sent.push('plain');

        return Promise.resolve({ id: 'evt_2' });
      },
      duplicateEventWithGuests: () => {
        sent.push('guests');

        return Promise.resolve({ event: { id: 'evt_3' }, guestsCopied: 7 });
      },
    };

    expect(await duplicateEvent(client, 'evt_1', '2027-05-15', '16:00', t, true)).toEqual({
      kind: 'created',
      href: copyHref('evt_3', 'evt_1'),
      copied: 7,
    });
    expect(await duplicateEvent(client, 'evt_1', '2027-05-15', '16:00', t)).toMatchObject({
      copied: null,
    });
    expect(sent).toEqual(['guests', 'plain']);
  });

  it('answers a list too big as the copy refusal, keeping nothing made', async () => {
    const over = new ApiError({
      type: 'https://soirely.com/errors/plan_limit_reached',
      title: 'Plan limit reached.',
      status: 403,
      limit: 'guests_per_event',
      plan: 'free',
      allowed: 100,
      adding: 156,
    });
    const client: DuplicatesEvents = {
      duplicateEvent: () => Promise.resolve({ id: 'x' }),
      duplicateEventWithGuests: () => Promise.reject(over),
    };
    const answer = await duplicateEvent(client, 'evt_1', '2027-05-15', '16:00', t, true);

    expect(answer.kind).toBe('limited');
    expect(answer).toMatchObject({
      refusal: { planLimit: true, ways: [], untick: expect.any(String) },
    });
    expect(answeredRun(duplicateRunOf({ date: '2027-05-15', time: '16:00' }), answer).status).toBe(
      'editing',
    );
  });

  it('answers read-only as the refusal that keeps the form, copying guests or not (sc-3937)', async () => {
    const readOnly = new ApiError({
      type: 'https://soirely.com/errors/billing_read_only',
      title: 'The organisation is read-only until the payment is made.',
      status: 403,
    });
    const client: DuplicatesEvents = {
      duplicateEvent: () => Promise.reject(readOnly),
      duplicateEventWithGuests: () => Promise.reject(readOnly),
    };

    for (const copyGuests of [false, true]) {
      const answer = await duplicateEvent(
        client,
        'evt_1',
        '2027-05-15',
        '16:00',
        t,
        copyGuests,
        'en',
        'Ìrè Events',
      );

      expect(answer.kind).toBe('readOnly');
      expect(
        answeredRun(duplicateRunOf({ date: '2027-05-15', time: '16:00' }), answer).status,
      ).toBe('editing');
    }
  });

  it('answers the event ceiling as no plan limit', async () => {
    const ceiling = new ApiError({
      type: 'https://soirely.com/errors/event_capacity_reached',
      title: 'Full.',
      status: 403,
      ceiling: 10000,
      onEvent: 10000,
      adding: 1,
    });
    const client: DuplicatesEvents = {
      duplicateEvent: () => Promise.resolve({ id: 'x' }),
      duplicateEventWithGuests: () => Promise.reject(ceiling),
    };
    const answer = await duplicateEvent(client, 'evt_1', '2027-05-15', '16:00', t, true);

    expect(answer).toMatchObject({ kind: 'limited', refusal: { planLimit: false } });
  });

  it('says the plan is fixed elsewhere only for a plan limit met by somebody with billing.manage', async () => {
    const plan = limitRefusalOf(
      new ApiError({
        type: 'https://soirely.com/errors/plan_limit_reached',
        title: 'Plan limit reached.',
        status: 403,
        limit: 'guests_per_event',
        plan: 'free',
        allowed: 100,
        adding: 156,
      }),
      'copy',
      t,
      'en',
    );

    expect(plan).not.toBeNull();
    expect(sayPlanFixedElsewhere(plan!, true)).toBe(true);
    expect(sayPlanFixedElsewhere(plan!, false)).toBe(false);
    expect(sayPlanFixedElsewhere({ planLimit: false }, true)).toBe(false);
  });
});
