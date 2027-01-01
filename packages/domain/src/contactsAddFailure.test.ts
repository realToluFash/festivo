import { ApiError, ApiUnreachableError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { peopleCeilingWords, peopleLimitWords } from './limitRefusal.ts';
import {
  batchCapacityOf,
  contactsAddFailureOf,
  peopleIn,
  peopleLimitLift,
  planRoom,
  reviewRowsOf,
} from './contactsReview.ts';
import { type Translate } from './eventWords.ts';

import { PLAN_NAMES } from './planNames.ts';

const t = ((key: string, values?: Record<string, string | number>) =>
  key === 'plan.name.free'
    ? PLAN_NAMES.en.free
    : values == null
      ? key
      : `${key} ${JSON.stringify(values)}`) as Translate;

const problem = (code: string) =>
  new ApiError({ type: `https://soirely.com/errors/${code}`, title: 'No.', status: 403 });

describe("From contacts' Add while read-only (sc-3937)", () => {
  it('is refused as Add guest is: the organisation, the form kept, and Back to the form', () => {
    expect(contactsAddFailureOf(problem('billing_read_only'), t, 'Ìrè Events')).toEqual({
      kind: 'readOnly',
      refusal: {
        title: 'readOnly.title {"organisation":"Ìrè Events"}',
        safe: 'readOnly.safe.form',
        back: 'readOnly.back.form',
      },
    });
  });

  it('keeps the plan limit, offline and any other failure as they were', () => {
    expect(contactsAddFailureOf(problem('plan_limit_reached'), t, 'x')).toEqual({
      kind: 'planLimit',
      room: null,
    });
    expect(contactsAddFailureOf(new ApiUnreachableError(), t, 'x')).toEqual({ kind: 'offline' });
    expect(contactsAddFailureOf(problem('validation_failed'), t, 'x')).toEqual({ kind: 'failed' });
  });
});

describe("From contacts' plan-limit words (sc-169213)", () => {
  const until = 'Friday 18 Dec at 23:59 GMT';
  const raised = { planAllowed: 100, endsAt: '2026-12-19T00:00:00Z', until };

  const refused = new ApiError({
    type: 'https://soirely.com/errors/plan_limit_reached',
    title: 'No.',
    status: 403,
    limit: 'guests_per_event',
    plan: 'free',
    allowed: 150,
    used: 149,
    raised,
  });

  function expectRaisedWords(room: {
    plan: string;
    allowed: number | null;
    people: number;
    raised: typeof raised | null;
  }) {
    const projected = planRoom(room, 3);
    expect(projected).toMatchObject({ over: true, after: 152, allowed: 150 });
    if (projected == null) throw new Error('Expected a projected count');
    expect(
      peopleLimitWords({ ...room, allowed: projected.allowed, count: projected.after }, t),
    ).toEqual({
      title: 'limitReached.title.peopleRaised {"count":150}',
      raised: `limitReached.raised {"until":"${until}","plan":"Free","planAllowed":100}`,
      figure: 'limitReached.figure.peopleRaised {"count":152,"allowed":150,"plan":"Free"}',
    });
  }

  it('uses the active raise when review opens', () => {
    expectRaisedWords({ plan: 'free', allowed: 150, people: 149, raised });
  });

  it('uses the actual refusal when Add crosses the limit', () => {
    const failure = contactsAddFailureOf(refused, t, 'Ìrè Events');
    if (failure.kind !== 'planLimit' || failure.room == null)
      throw new Error('Expected a room in the refusal');
    expectRaisedWords(failure.room);
  });

  it('uses the plan words when there is no raise in force', () => {
    expect(peopleLimitWords({ plan: 'free', allowed: 100, count: 102 }, t)).toEqual({
      title: 'limitReached.title.people {"count":100}',
      raised: null,
      figure: 'limitReached.figure.people {"count":102,"allowed":100,"plan":"Free"}',
    });
  });
});

it('uses the first catalogue allowance that covers the whole batch before and after Add', () => {
  const higherAllowances = [
    { plan: 'solo', allowed: 110 },
    { plan: 'agency', allowed: 120 },
    { plan: 'enterprise', allowed: 10_000 },
  ] as const;
  const room = {
    plan: 'free',
    allowed: 100,
    people: 95,
    ceiling: 10_000,
    raised: null,
    organisationId: 'org',
    onContract: false,
    higherAllowances: [...higherAllowances],
  };
  expect(peopleLimitLift(room, 110)).toEqual(higherAllowances[0]);
  expect(peopleLimitLift(room, 111)).toEqual(higherAllowances[1]);
  expect(peopleLimitLift(room, 121)).toEqual(higherAllowances[2]);
  expect(peopleLimitLift(room, 10_001)).toBeNull();
  expect(peopleLimitLift({ ...room, onContract: true }, 110)).toBeNull();

  const failure = contactsAddFailureOf(
    new ApiError({
      type: 'https://soirely.com/errors/plan_limit_reached',
      title: 'No.',
      status: 403,
      plan: room.plan,
      allowed: room.allowed,
      used: room.people,
      ceiling: room.ceiling,
      higherAllowances: room.higherAllowances,
    }),
    t,
    'Ìrè Events',
  );
  if (failure.kind !== 'planLimit' || failure.room == null)
    throw new Error('Expected a room in the refusal');
  expect(peopleLimitLift(failure.room, 121)).toEqual(higherAllowances[2]);
});

describe('the guest batch capacity ceiling (sc-181860)', () => {
  it('counts companions on an uncapped plan and refuses only above the event ceiling', () => {
    const { rows } = reviewRowsOf([{ name: 'Ireti', numbers: [], email: null }], 'NG');
    const room = { people: 9_998, allowed: null, ceiling: 10_000 };
    rows[0]!.places = 1;
    expect(planRoom(room, peopleIn(rows))).toBeNull();
    expect(batchCapacityOf(room.people, peopleIn(rows), room.ceiling)).toBeNull();

    rows[0]!.places = 2;
    expect(batchCapacityOf(room.people, peopleIn(rows), room.ceiling)).toEqual({
      ceiling: 10_000,
      onEvent: 9_998,
      after: 10_001,
    });
  });

  it('uses the server’s counts in Not added when the event fills during review', () => {
    const failure = contactsAddFailureOf(
      new ApiError({
        type: 'https://soirely.com/errors/event_capacity_reached',
        title: 'No.',
        status: 403,
        ceiling: 10_000,
        onEvent: 9_995,
        adding: 9,
      }),
      t,
      'Ìrè Events',
    );
    if (failure.kind !== 'capacity') throw new Error('Expected an event capacity refusal');
    expect(failure.capacity).toEqual({ ceiling: 10_000, onEvent: 9_995, after: 10_004 });
    expect(peopleCeilingWords(failure.capacity.ceiling, failure.capacity.after, t)).toEqual({
      title: 'limitReached.title.ceiling {"ceiling":10000}',
      figure: 'limitReached.figure.ceiling {"count":10004,"ceiling":10000}',
      raised: null,
    });
  });
});
