import { ApiError, ApiUnreachableError } from '@soirely/api-client';
import { NotReached } from '@soirely/domain';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  SHARING_KNOWN,
  type ShareStep,
  shareByPassed,
  shareRefusal,
  stepEventSharing,
  stepSharing,
} from './tableSharing.ts';

const run = (...steps: ShareStep[]) => steps.reduce(stepSharing, SHARING_KNOWN);
const ask = { type: 'ask', act: 'share' } as const;
const send = { type: 'send' } as const;
const lost = { type: 'lost' } as const;

describe('sharing an event’s tables (sc-209020)', () => {
  it('goes nowhere until the question is confirmed', () => {
    expect(run(send)).toBe(SHARING_KNOWN);
    expect(run(ask, { type: 'keep' })).toEqual(SHARING_KNOWN);
  });

  it('takes no second press, no other question and no way out while it is sent', () => {
    const sending = run(ask, send);

    for (const step of [send, ask, { type: 'keep' }, { type: 'read', shared: true }] as const)
      expect(stepSharing(sending, step)).toBe(sending);
  });

  it.each([
    ['share', 'shared'],
    ['stop', 'stopped'],
  ] as const)('says a confirmed %s', (act, said) => {
    expect(run({ type: 'ask', act }, send, { type: 'done' })).toEqual({ ...SHARING_KNOWN, said });
  });

  it('keeps the question open after a failure, to try again', () => {
    const failed = run(ask, send, { type: 'failed' });

    expect(failed).toMatchObject({ asking: 'share', stage: 'known', failed: true });
    expect(stepSharing(failed, send)).toMatchObject({ stage: 'sending', failed: false });
  });

  it('closes the question on a refusal', () => {
    expect(run(ask, send, { type: 'refused' })).toMatchObject({
      asking: null,
      refused: true,
      said: 'refused',
    });
  });

  it('offers neither act after a lost answer until a read settles it', () => {
    const unsure = run(ask, send, lost);

    expect(unsure).toMatchObject({ stage: 'unsure', asking: null, said: null });
    expect(stepSharing(unsure, ask)).toBe(unsure);
    expect(stepSharing(unsure, send)).toBe(unsure);
    expect(stepSharing(unsure, { type: 'read', shared: true }).said).toBe('shared');
    expect(stepSharing(unsure, { type: 'read', shared: false }).said).toBe('notShared');
    expect(stepSharing(unsure, { type: 'read', shared: null })).toEqual(SHARING_KNOWN);
  });

  it('goes back to unsure when the check fails, counting each', () => {
    const once = run(ask, send, lost, { type: 'check' }, { type: 'readFailed' });
    const twice = [{ type: 'check' }, { type: 'readFailed' }] as const;

    expect(once).toMatchObject({ stage: 'unsure', missed: 1 });
    expect(twice.reduce(stepSharing, once)).toMatchObject({ stage: 'unsure', missed: 2 });
  });
});

describe('what an error says about the change', () => {
  const answered = (status: number) => new ApiError({ type: 'about:blank', title: '', status });

  it.each([
    ['a 403', answered(403), 'refused'],
    ['a 404', answered(404), 'failed'],
    ['a 422', answered(422), 'failed'],
    ['a 408', answered(408), 'lost'],
    ['a 500', answered(500), 'lost'],
    ['a gateway’s 504', answered(504), 'lost'],
    ['a dropped connection', new ApiUnreachableError(new TypeError('gone')), 'lost'],
    ['a session that could not be renewed before the send', new ApiUnreachableError(), 'failed'],
    ['20 s with no answer', new NotReached(), 'lost'],
  ] as const)('%s is %s', (_, error, refusal) => {
    expect(shareRefusal(error)).toBe(refusal);
  });
});

describe('two events on one screen', () => {
  const asked = { eventId: 'one', standing: run(ask, send) };

  it('drops an answer for the event that was left once the other has asked', () => {
    const other = stepEventSharing(asked, { eventId: 'two', step: ask });

    expect(other).toMatchObject({ eventId: 'two', standing: { asking: 'share', stage: 'known' } });
    expect(stepEventSharing(other, { eventId: 'one', step: { type: 'done' } })).toBe(other);
  });

  it('reads nothing of one event into the other', () => {
    const read = { type: 'read', shared: true } as const;

    expect(stepEventSharing(asked, { eventId: 'two', step: read })).toBe(asked);
  });
});

describe('Share by', () => {
  it('has passed only after its day, and only while nothing is shared', () => {
    expect(shareByPassed({ by: '2026-11-02', sharedOn: null }, '2026-11-03')).toBe(true);
    expect(shareByPassed({ by: '2026-11-03', sharedOn: null }, '2026-11-03')).toBe(false);
    expect(shareByPassed({ by: '2026-11-02', sharedOn: '2026-11-01' }, '2026-11-03')).toBe(false);
    expect(shareByPassed({ by: null, sharedOn: null }, '2026-11-03')).toBe(false);
  });
});

describe('the unseated warning', () => {
  const i18n = createInstance();
  void i18n.init({ lng: 'en', resources: { en: { translation: en } } });

  it('reads one and several', () => {
    const words = (count: number) => i18n.t('seating.share.askShareUnseated', { count });

    expect(words(1)).toMatch(/^1 guest who is coming doesn’t have a seat yet\./u);
    expect(words(12)).toMatch(/^12 guests who are coming don’t have a seat yet\./u);
  });
});
