import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  LIMITS,
  LW,
  answerOf,
  endOf,
  limitStateOf,
  mayAsk,
  notSentLine,
  planWayOf,
  RAISED,
  SAMPLE,
  goLiveOf,
  limitState,
  refusalOf,
  untilOf,
} from './limitRules.ts';
import { LIMIT_BOARDS } from './LimitReachedBoards.ts';

describe('the refusal at a limit, in the app (sc-3930)', () => {
  it('titles each limit with its count, without a full stop', () => {
    expect(refusalOf('liveEvents').title).toBe('Your plan allows 2 live events at once');
    expect(refusalOf('guestAdded').title).toBe('Your plan allows 100 people per event');
    expect(refusalOf('seatInvite').title).toBe('Your plan allows 3 team seats');
    expect(LW.seatsTitle(1)).toBe('Your plan allows 1 team seat');
    expect(refusalOf('seatAccept').title).toBe('Every team seat at Ìrè Events is in use');
    expect(refusalOf('ceilingGuest').title).toBe('An event can have up to 10,000 people');
    for (const limit of LIMITS) expect(refusalOf(limit).title.endsWith('.')).toBe(false);
  });

  it('gives a figure line ending with the plan, none on an accept, no plan under the ceiling', () => {
    expect(refusalOf('liveEvents').figure).toBe('2 of 2 live events · Free plan');
    expect(refusalOf('guestAdded').figure).toBe(
      '100 of 100 people · companions count as people · Free plan',
    );
    expect(refusalOf('seatAccept').figure).toBeNull();
    expect(refusalOf('ceilingGuest').figure).not.toMatch(/plan/u);
  });

  it('gives billing.manage the in-app line, Ask an owner otherwise, and neither under the ceiling', () => {
    expect(planWayOf(refusalOf('liveEvents'), 'manage')).toBe('inApp');
    expect(LW.inApp).not.toMatch(/web|website|online|upgrade/iu);
    expect(planWayOf(refusalOf('liveEvents'), 'other')).toBe('ask');
    expect(planWayOf(refusalOf('seatAccept'), 'manage')).toBe('ask');
    expect(planWayOf(refusalOf('ceilingGuest'), 'manage')).toBeNull();
    expect(planWayOf(refusalOf('ceilingGuest'), 'other')).toBeNull();
  });

  it('lists the free ways past in order, and one way back for each', () => {
    expect(refusalOf('seatInvite').ways).toEqual(['withdraw', 'removeMember']);
    expect(refusalOf('liveEvents').ways).toEqual(['goLive']);
    expect(refusalOf('ceilingGuest').ways).toEqual(['removeGuest']);
    expect(refusalOf('seatAccept').back).toBe('Not now');
    expect(refusalOf('liveEvents').back).toBe('Back to the draft');
    expect(refusalOf('ceilingGuest').back).toBe('Back to the form');
  });

  it('names the first event to end in its own zone, 24-hour', () => {
    const { date, time } = endOf('2026-07-04T22:00:00Z', 'Europe/London');

    expect(LW.goLive('Summer gala', date, time)).toBe(
      'Another event can go live when Summer gala ends, on Saturday 4 July at 23:00.',
    );
  });

  it('sends only from ready or Not sent, and goes Not sent offline', () => {
    expect(mayAsk({ now: 'ready' })).toBe(true);
    expect(mayAsk({ now: 'notSent' })).toBe(true);
    expect(mayAsk({ now: 'sending' })).toBe(false);
    expect(mayAsk({ now: 'sent', owners: 'one' })).toBe(false);
    expect(answerOf(true, 'one')).toEqual({ now: 'notSent' });
    expect(answerOf(false, 'one')).toEqual({ now: 'sent', owners: 'one' });
  });

  it('past the hourly limit names the 429’s minute, rounded up, and falls back to in a moment (sc-171229)', () => {
    const answered = Date.parse('2026-12-14T10:08:10Z');
    const limited = answerOf(false, 'several', '1100', answered);

    expect(limited).toEqual({ now: 'notSent', liftsAt: Date.parse('2026-12-14T10:27:00Z') });
    expect(notSentLine(limited)).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
    expect(mayAsk(limited)).toBe(true);
    for (const header of ['0', '-1', '1.5', '', 'soon'])
      expect(answerOf(false, 'several', header, answered)).toEqual({ now: 'notSent' });
    expect(notSentLine({ now: 'notSent' })).toBe('Not sent. Try again in a moment.');
    expect(answerOf(true, 'several', '1100', answered)).toEqual({ now: 'notSent' });
    expect(limitState('liveLimited')).toMatchObject({ role: 'other', limited: true });
  });

  it('opens an unknown state as live events for billing.manage', () => {
    expect(limitStateOf('nonsense')).toBe('liveManage');
    expect(limitStateOf(undefined)).toBe('liveManage');
  });
});

describe('the refusal while Soirely support has raised the limit (sc-169213)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the value in force, Soirely support, the end and the plan’s own value', () => {
    const live = refusalOf('liveEvents', 'raised');

    expect(live.title).toBe('Soirely support raised your limit to 4 live events at once');
    expect(live.raised).toBe(
      'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 2.',
    );
    expect(refusalOf('guestAdded', 'raised').title).toBe(
      'Soirely support raised your limit to 150 people per event',
    );
    expect(refusalOf('guestAdded', 'raised').raised).toMatch(/your Free plan allows 100\.$/u);
    expect(refusalOf('seatInvite', 'raised').title).toBe(
      'Soirely support raised your limit to 5 team seats',
    );
  });

  it('counts the figure line against the value in force, not the plan', () => {
    expect(refusalOf('liveEvents', 'raised').figure).toBe(
      '4 of 4 live events · raised by Soirely support',
    );
    expect(refusalOf('guestAdded', 'raised').figure).toMatch(/^150 of 150 people/u);
  });

  it('keeps the ways past, and reads as before with no override in force', () => {
    expect(refusalOf('liveEvents', 'raised').ways).toEqual(refusalOf('liveEvents').ways);
    expect(refusalOf('seatInvite', 'raised').ways).toEqual(['withdraw', 'removeMember']);
    expect(refusalOf('liveEvents', 'raised').plan?.line).toBeNull();
    for (const limit of LIMITS) expect(refusalOf(limit).raised).toBeNull();
    expect(refusalOf('ceilingGuest', 'raised').raised).toBeNull();
    expect(refusalOf('seatAccept', 'raised').raised).toBeNull();
  });

  it('writes the end as the override’s start email does, its last minute in the reader’s zone', () => {
    expect(untilOf('2026-12-19T00:00:00Z', 'Europe/London')).toBe('Friday 18 Dec at 23:59 GMT');
    expect(untilOf('2026-06-30T23:00:00Z', 'Europe/London')).toBe('Tuesday 30 Jun at 23:59 GMT+1');
    expect(untilOf('2026-12-19T00:00:00Z', 'Africa/Lagos')).toBe('Saturday 19 Dec at 00:59 GMT+1');
  });

  it("names Lagos and London's summer by their own offset when the engine's zone part reads GMT, as qa3's iPhone did", () => {
    const Real = Intl.DateTimeFormat;
    vi.stubGlobal('Intl', {
      ...Intl,
      DateTimeFormat: function (language: string, options: Intl.DateTimeFormatOptions) {
        const real = new Real(language, options);
        return {
          format: (at: Date) => real.format(at),
          formatToParts: (at: Date) =>
            real
              .formatToParts(at)
              .map((part) => (part.type === 'timeZoneName' ? { ...part, value: 'GMT' } : part)),
          resolvedOptions: () => real.resolvedOptions(),
        };
      },
    });

    expect(untilOf('2026-12-19T00:00:00Z', 'Africa/Lagos')).toBe('Saturday 19 Dec at 00:59 GMT+1');
    expect(untilOf('2026-06-30T23:00:00Z', 'Europe/London')).toBe('Tuesday 30 Jun at 23:59 GMT+1');
    expect(untilOf('2026-12-19T00:00:00Z', 'Europe/London')).toBe('Friday 18 Dec at 23:59 GMT');
  });
});

describe('the go-live line under support’s raise (sc-169213, Decided 14 Dec)', () => {
  const ending = (endsAt: string) => ({ name: 'Summer gala', endsAt, timeZone: 'Europe/London' });

  it('names the first event to end when it ends before the raise does', () => {
    const live = refusalOf('liveEvents', 'raised', ending('2026-12-12T23:00:00Z'));

    expect(live.ways).toEqual(['goLive']);
    expect(live.firstToEnd?.endsAt).toBe('2026-12-12T23:00:00Z');
  });

  it('leaves the line out, with nothing in its place, when the event outlasts the raise', () => {
    const live = refusalOf('liveEvents', 'raised', ending('2026-12-20T22:00:00Z'));

    expect(live.ways).toEqual([]);
    expect(live.firstToEnd).toBeNull();
    expect(live.plan?.line).toBeNull();
  });

  it('decides by the raise’s own end, to the minute', () => {
    expect(goLiveOf(ending('2026-12-18T23:59:00Z'), 4, 'raised')).not.toBeNull();
    expect(goLiveOf(ending(RAISED.endsAt), 4, 'raised')).toBeNull();
  });

  it('leaves the line out once the raise has ended with 4 live on the plan’s 2', () => {
    const ended = refusalOf('liveEvents', 'ended');

    expect(ended.title).toBe('Your plan allows 2 live events at once');
    expect(ended.figure).toBe('4 of 2 live events · Free plan');
    expect(ended.raised).toBeNull();
    expect(ended.ways).toEqual([]);
  });

  it('keeps the line with no override, the count at the plan’s value', () => {
    expect(refusalOf('liveEvents').firstToEnd).toEqual(SAMPLE.firstToEnd);
    expect(refusalOf('liveEvents').ways).toEqual(['goLive']);
  });

  it('lists both left-out states among the boards, each reading as its rule says', () => {
    const hrefs = LIMIT_BOARDS.map((board) => board.href);
    const outlasts = limitState('liveRaisedOutlasts');
    const ended = limitState('liveRaiseEnded');

    expect(hrefs).toContain('/demo/limit-reached?state=liveRaisedOutlasts');
    expect(hrefs).toContain('/demo/limit-reached?state=liveRaiseEnded');
    expect(refusalOf(outlasts.limit, outlasts.override, outlasts.firstToEnd).ways).toEqual([]);
    expect(refusalOf(ended.limit, ended.override).ways).toEqual([]);
  });
});

describe('the lowest plan that lifts the limit, in the app (sc-181860)', () => {
  it('names Solo, Agency or Enterprise with that plan’s amount', () => {
    expect(refusalOf('liveEvents').plan?.line).toBe('Solo allows 10 live events at once.');
    expect(refusalOf('liveEvents', 'none', SAMPLE.firstToEnd, 'solo').plan?.line).toBe(
      'Agency allows 30 live events at once.',
    );
    expect(refusalOf('liveEvents', 'none', SAMPLE.firstToEnd, 'agency').plan?.line).toBe(
      'Enterprise has no limit on live events.',
    );
    expect(refusalOf('guestAdded').plan?.line).toBe('Solo has no limit on people per event.');
    expect(refusalOf('seatInvite').plan?.line).toBe('Agency allows 10 team seats.');
    expect(refusalOf('seatInvite', 'none', SAMPLE.firstToEnd, 'agency').plan?.line).toBe(
      'Enterprise has no limit on team seats.',
    );
  });

  it('buys nothing: billing.manage keeps the in-app line on every plan', () => {
    for (const on of ['free', 'solo', 'agency'] as const)
      expect(planWayOf(refusalOf('liveEvents', 'none', SAMPLE.firstToEnd, on), 'manage')).toBe(
        'inApp',
      );
    expect(refusalOf('liveEvents', 'none', SAMPLE.firstToEnd, 'solo').figure).toBe(
      '10 of 10 live events · Solo plan',
    );
  });

  it('names no plan past the ceiling or under a raise', () => {
    expect(refusalOf('ceilingGuest').plan).toBeNull();
    expect(refusalOf('guestAdded', 'raised').plan?.line).toBeNull();
  });
});
