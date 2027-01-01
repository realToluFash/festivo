import { ApiError } from '@soirely/api-client';
import { describe, expect, it, vi } from 'vitest';

import { type Translate } from './eventWords.ts';
import {
  askLiftsAt,
  askNotSentLine,
  limitLiftLine,
  limitRefusalOf,
  type OwnerAsk,
  ownerAskPress,
  planStepOf,
} from './limitRefusal.ts';

import { PLAN_NAMES } from './planNames.ts';

const t = ((key: string, values?: Record<string, string | number>) =>
  key === 'plan.name.free'
    ? PLAN_NAMES.en.free
    : values == null
      ? key
      : `${key} ${JSON.stringify(values)}`) as Translate;

function refused(code: string, members: Record<string, unknown>): ApiError {
  return new ApiError({
    type: `https://soirely.com/errors/${code}`,
    title: 'No.',
    status: 403,
    ...members,
  });
}

const PLAN = { limit: 'live_events', plan: 'free', used: 2, allowed: 2 };

describe('limitRefusalOf (sc-3930)', () => {
  it('reads anything but the two problems as no refusal', () => {
    expect(limitRefusalOf(new Error('offline'), 'makeLive', t, 'en-GB')).toBeNull();
    expect(limitRefusalOf(refused('event_concluded', {}), 'makeLive', t, 'en-GB')).toBeNull();
  });

  it('names the event that ends first in its own zone, and offers no plan way', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', {
        ...PLAN,
        event: {
          id: 'ev_9',
          name: 'Summer gala',
          endsAt: '2026-11-07T23:00:00+00:00',
          timeZone: 'Europe/London',
        },
      }),
      'makeLive',
      t,
      'en-GB',
    );

    expect(refusal).toEqual({
      title: 'limitReached.title.live {"count":2}',
      line: null,
      raised: null,
      figure: 'limitReached.figure.live {"count":2,"allowed":2,"plan":"Free"}',
      safe: 'limitReached.safe.draft',
      goLive:
        'limitReached.goLive {"event":"Summer gala","date":"Saturday 7 November","time":"23:00"}',
      ways: [],
      untick: null,
      planLimit: true,
      planWay: null,
      back: 'limitReached.back.draft',
    });
  });

  it.each([
    ['es', '2026-11-08T08:00:00Z', 'domingo, 8 de noviembre', '09:00'],
    ['es', '2026-11-07T23:30:00Z', 'domingo, 8 de noviembre', '00:30'],
    ['en-GB', '2026-11-08T08:00:00Z', 'Sunday 8 November', '09:00'],
  ])(
    'writes the live event’s end in %s at %s when Intl drops Spanish hour padding',
    (locale, endsAt, date, time) => {
      const DateTimeFormat = Intl.DateTimeFormat;

      function HermesDateTimeFormat(tag: string, options: Intl.DateTimeFormatOptions) {
        const format = new DateTimeFormat(tag, options);
        if (tag !== 'es' || options.hour == null) return format;

        const formatToParts = (moment: Date) =>
          format
            .formatToParts(moment)
            .map((part) =>
              part.type === 'hour' ? { ...part, value: part.value.replace(/^0/u, '') } : part,
            );

        return {
          formatToParts,
          format: (moment: Date) =>
            formatToParts(moment)
              .map(({ value }) => value)
              .join(''),
        };
      }

      vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: HermesDateTimeFormat });
      try {
        const event = { id: 'ev_9', name: 'Summer gala', endsAt, timeZone: 'Europe/Madrid' };
        const error = refused('plan_limit_reached', { ...PLAN, event });

        expect(limitRefusalOf(error, 'makeLive', t, locale)?.goLive).toBe(
          t('limitReached.goLive', { event: event.name, date, time }),
        );
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('gives an accepted invitation no figure, no way past and no plan line', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, limit: 'team_seats', organisation: 'Ìrè Events' }),
      'seatAccept',
      t,
      'en-GB',
    );

    expect(refusal).toMatchObject({
      title: 'limitReached.title.accept {"organisation":"Ìrè Events"}',
      figure: null,
      ways: [],
      planLimit: false,
      back: 'limitReached.back.notNow',
    });
  });

  it('keeps an approval refused for a seat waiting, titled as an invitation sent, back by Not now', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, limit: 'team_seats', used: 3, allowed: 3 }),
      'seatApprove',
      t,
      'en-GB',
      'Kemi Adeyemi',
    );

    expect(refusal).toEqual({
      title: 'limitReached.title.seats {"count":3}',
      line: null,
      raised: null,
      figure: 'limitReached.figure.seats {"count":3,"allowed":3,"plan":"Free"}',
      safe: 'limitReached.safe.request {"name":"Kemi Adeyemi"}',
      goLive: null,
      ways: ['withdraw', 'removeMember'],
      untick: null,
      planLimit: true,
      planWay: null,
      back: 'limitReached.back.notNow',
    });
  });

  it('keeps a restore refused for a seat suspended, with the seat ways and Not now', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, limit: 'team_seats', used: 3, allowed: 3 }),
      'seatRestore',
      t,
      'en-GB',
      'Chidi Okoro',
    );

    expect(refusal).toMatchObject({
      title: 'limitReached.title.seats {"count":3}',
      figure: 'limitReached.figure.seats {"count":3,"allowed":3,"plan":"Free"}',
      safe: 'limitReached.safe.restore {"name":"Chidi Okoro"}',
      ways: ['withdraw', 'removeMember'],
      planLimit: true,
      planWay: null,
      back: 'limitReached.back.notNow',
    });
  });

  it('gives the ceiling Remove a guest alone, and no plan line', () => {
    const refusal = limitRefusalOf(
      refused('event_capacity_reached', { ceiling: 10000, onEvent: 10000, adding: 1 }),
      'guestAdded',
      t,
      'en-GB',
    );

    expect(refusal).toMatchObject({ ways: ['removeGuest'], planLimit: false });
  });

  it('gives an import its people, the room left, and its way back (sc-3781)', () => {
    const plan = limitRefusalOf(
      refused('plan_limit_reached', {
        ...PLAN,
        limit: 'guests_per_event',
        used: 62,
        allowed: 100,
        adding: 50,
      }),
      'guestImport',
      t,
      'en-GB',
    );
    const ceiling = limitRefusalOf(
      refused('event_capacity_reached', { ceiling: 10_000, onEvent: 9_820, adding: 400 }),
      'guestImport',
      t,
      'en-GB',
    );

    expect(plan).toMatchObject({
      line: 'limitReached.importOver {"count":50,"room":38}',
      raised: null,
      figure: 'limitReached.figure.import {"count":62,"allowed":100,"plan":"Free"}',
      safe: 'limitReached.safe.import',
      ways: ['removeGuest'],
      back: 'limitReached.back.import',
    });
    expect(ceiling).toMatchObject({
      line: 'limitReached.importOver {"count":400,"room":180}',
      raised: null,
      figure: 'limitReached.figure.ceilingImport {"count":9820,"ceiling":10000}',
      ways: ['removeGuest'],
      planLimit: false,
    });
  });

  it('gives a copy the untick line and never Remove a guest', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', {
        ...PLAN,
        limit: 'guests_per_event',
        allowed: 100,
        adding: 142,
      }),
      'copy',
      t,
      'en-GB',
    );

    expect(refusal).toMatchObject({
      line: 'limitReached.copy.overPlan {"count":142,"limit":100}',
      ways: [],
      untick: 'limitReached.copy.untick',
    });
  });
});

describe('a refusal under Soirely support’s raise (sc-169213)', () => {
  const raised = {
    planAllowed: 2,
    endsAt: '2026-12-19T00:00:00+00:00',
    until: 'Friday 18 Dec at 23:59 GMT',
  };

  it('titles and counts against the raised value, says until when and what the plan allows after', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, used: 4, allowed: 4, raised }),
      'makeLive',
      t,
      'en-GB',
    );

    expect(refusal).toMatchObject({
      title: 'limitReached.title.liveRaised {"count":4}',
      raised:
        'limitReached.raised {"until":"Friday 18 Dec at 23:59 GMT","plan":"Free","planAllowed":2}',
      figure: 'limitReached.figure.liveRaised {"count":4,"allowed":4,"plan":"Free"}',
      goLive: null,
    });
  });

  it('keeps a guest’s line and follows it with the raised one', () => {
    const refusal = limitRefusalOf(
      refused('plan_limit_reached', {
        ...PLAN,
        limit: 'guests_per_event',
        used: 150,
        allowed: 150,
        raised: { ...raised, planAllowed: 100 },
      }),
      'guestAdded',
      t,
      'en-GB',
    );

    expect(refusal).toMatchObject({
      title: 'limitReached.title.peopleRaised {"count":150}',
      line: 'limitReached.guestFull {"count":150}',
      raised:
        'limitReached.raised {"until":"Friday 18 Dec at 23:59 GMT","plan":"Free","planAllowed":100}',
      figure: 'limitReached.figure.peopleRaised {"count":150,"allowed":150,"plan":"Free"}',
    });
  });

  it('reads as sc-3930’s with no raise in force, and never on an accept', () => {
    const plain = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, raised: null }),
      'makeLive',
      t,
      'en-GB',
    );
    const accept = limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, limit: 'team_seats', raised }),
      'seatAccept',
      t,
      'en-GB',
    );

    expect(plain).toMatchObject({ title: 'limitReached.title.live {"count":2}', raised: null });
    expect(accept).toMatchObject({ raised: null, figure: null });
  });
});

describe('the plan’s way past (sc-100169)', () => {
  const met = (members: Record<string, unknown>, at: 'makeLive' | 'seatAccept' = 'makeLive') =>
    limitRefusalOf(
      refused('plan_limit_reached', { ...PLAN, organisationId: 'org_1', ...members }),
      at,
      t,
      'en-GB',
    ) ?? expect.fail('no refusal');

  it('is Change plan with billing.manage and Ask an owner without it', () => {
    const refusal = met({});

    expect(refusal.planWay).toEqual({
      organisationId: 'org_1',
      limit: 'live_events',
    });
    expect([planStepOf(refusal, true), planStepOf(refusal, false)]).toEqual(['change', 'ask']);
  });

  it('is Ask an owner for an invitee whatever their role would be', () => {
    expect(planStepOf(met({ limit: 'team_seats' }, 'seatAccept'), true)).toBe('ask');
  });

  it('is neither on a contract', () => {
    const refusal = met({ onContract: true });

    expect([planStepOf(refusal, true), planStepOf(refusal, false)]).toEqual([null, null]);
  });

  it('is neither on the ceiling', () => {
    const refusal =
      limitRefusalOf(
        refused('event_capacity_reached', { ceiling: 10_000, onEvent: 10_000, adding: 1 }),
        'guestAdded',
        t,
        'en-GB',
      ) ?? expect.fail('no refusal');

    expect([planStepOf(refusal, true), planStepOf(refusal, false)]).toEqual([null, null]);
  });

  it('never words people per event as unlimited (sc-223959)', () => {
    const line = (allowed: number | null) =>
      limitLiftLine({ limit: 'guests_per_event', lift: { plan: 'solo', allowed } }, t);

    expect(line(10_000)).toBe(
      'limitReached.lift.guests_per_event.allowed {"plan":"plan.name.solo","count":10000}',
    );
    expect(line(null)).toBeNull();
  });

  it('words the catalogue recommendation and keeps it off an invitation acceptance', () => {
    const lift = { plan: 'agency', allowed: 30 };
    const refusal = met({ plan: 'solo', used: 10, allowed: 10, lift });

    expect(refusal.planWay).toMatchObject({ lift, needed: 11 });
    expect(limitLiftLine(refusal.planWay, t)).toBe(
      'limitReached.lift.live_events.allowed {"plan":"plan.name.agency","count":30}',
    );
    expect(limitLiftLine(met({ limit: 'team_seats', lift }, 'seatAccept').planWay, t)).toBeNull();
  });
});

describe('ownerAskPress (sc-100169)', () => {
  const seats = { organisationId: 'org_1', limit: 'team_seats' } as const;

  function pressing(...answers: (() => Promise<number>)[]) {
    const shown: OwnerAsk[] = [];
    const send = vi.fn(() => (answers.shift() ?? (() => new Promise<number>(() => undefined)))());
    const press = ownerAskPress((ask) => shown.push(ask));

    return {
      shown,
      send,
      press: async () => {
        press(seats, 'ev_9', send);
        await new Promise((done) => setTimeout(done));
      },
    };
  }

  it.each([1, 2])('reads a send to %i as sent, and a later press sends nothing', async (owners) => {
    const { shown, send, press } = pressing(() => Promise.resolve(owners));

    await press();
    await press();

    expect(shown).toEqual([{ now: 'sending' }, { now: 'sent', owners }]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no owner to send to', () => Promise.resolve(0)],
    ['a failure', () => Promise.reject(new Error('offline'))],
  ])('reads %s as not sent, and the next press sends again', async (_, answer) => {
    const { shown, send, press } = pressing(answer, () => Promise.resolve(1));

    await press();
    expect(shown.at(-1)).toEqual({ now: 'notSent' });
    await press();

    expect(shown.at(-1)).toEqual({ now: 'sent', owners: 1 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reads a 429 as not sent until the minute its Retry-After names, and the next press asks again', async () => {
    const limited = () => Promise.reject(tooMany('1140'));
    const { shown, send, press } = pressing(limited, limited);

    await press();
    expect(shown.at(-1)).toMatchObject({ now: 'notSent', liftsAt: expect.any(Number) });
    await press();

    expect(shown.filter((ask) => ask.now === 'sending')).toHaveLength(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sends nothing more on a second press while the first is under way', async () => {
    const { shown, send, press } = pressing();

    await press();
    await press();

    expect(shown).toEqual([{ now: 'sending' }]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('names the event for the people limit only', () => {
    const send = vi.fn(() => Promise.resolve(1));

    ownerAskPress(() => undefined)(seats, 'ev_9', send);
    ownerAskPress(() => undefined)({ ...seats, limit: 'guests_per_event' }, 'ev_9', send);

    expect(send.mock.calls).toEqual([
      ['org_1', 'team_seats', undefined],
      ['org_1', 'guests_per_event', 'ev_9'],
    ]);
  });
});

function tooMany(retryAfter: string | null): ApiError {
  const headers: Record<string, string> = retryAfter == null ? {} : { 'Retry-After': retryAfter };

  return new ApiError(
    { type: 'about:blank', title: 'Too many', status: 429 },
    new Response(null, { status: 429, headers }),
  );
}

describe('askLiftsAt (sc-171229)', () => {
  const pressed = new Date('2026-12-14T10:07:42Z');

  it('names the minute rounded up', () => {
    expect(askLiftsAt(tooMany('1140'), pressed)).toBe(Date.parse('2026-12-14T10:27:00Z'));
  });

  it.each([null, '', '0', '-5', '1140.5', 'soon', 'Mon, 14 Dec 2026 10:27:00 GMT'])(
    'names none for Retry-After %j',
    (header) => {
      expect(askLiftsAt(tooMany(header), pressed)).toBeNull();
    },
  );

  it('names none for any other refusal', () => {
    const busy = new ApiError(
      { type: 'about:blank', title: 'Down', status: 503 },
      new Response(null, { status: 503, headers: { 'Retry-After': '60' } }),
    );

    expect(askLiftsAt(busy, pressed)).toBeNull();
    expect(askLiftsAt(new Error('offline'), pressed)).toBeNull();
  });
});

describe('askNotSentLine (sc-171229)', () => {
  const liftsAt = Date.parse('2026-12-14T10:27:00Z');

  it.each([
    ['Europe/London', '10:27'],
    ['Africa/Lagos', '11:27'],
  ])('names the retry minute on a device in %s', async (zone, time) => {
    vi.stubEnv('TZ', zone);
    try {
      vi.resetModules();
      const { askNotSentLine: line } = await import('./limitRefusal.ts');

      expect(line({ now: 'notSent', liftsAt }, t, 'eventMessages', 'en-GB')).toBe(
        t('eventMessages.askLimited', { time }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('says in a moment when there is no retry minute', () => {
    expect(askNotSentLine({ now: 'notSent' }, t, 'limitReached', 'en-GB')).toBe(
      'limitReached.askNotSent',
    );
  });
});
