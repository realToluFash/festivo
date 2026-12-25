import { nextUp } from '@soirely/domain';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { CLOCKS } from '../events/EventsSample.ts';
import { needRows, readerOf } from '../events/NeedsYouModel.ts';
import { seatingStateOf } from '../seating/SeatingModel.ts';
import { oneUnseated, startOf } from '../seating/SeatingStart.ts';
import {
  SHARE_BOARDS,
  SHARE_DUE,
  SHARE_WORDS as W,
  type ShareAction,
  type ShareAnswer,
  type Sharing,
  isPassed,
  noticeAfter,
  permissionsAfter,
  reduceShare,
  shareCounts,
  shareDay,
  shareMilestones,
  shareStart,
  shareStateOf,
  sharingOf,
  tablesChange,
} from './shareTables.ts';

const i18n = createInstance();
void i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});

const TODAY = '2026-11-03';
const ZONE = 'Europe/London';
const due = sharingOf('shareCard');
const shared = sharingOf('shareShared');

const run = (s: Sharing, ...actions: ShareAction[]) => actions.reduce(reduceShare, s);

function pressed(s: Sharing, act: 'share' | 'stop', ...answers: ShareAnswer[]): Sharing {
  return run({ ...s, answers }, { type: 'ask', act }, { type: 'send', seated: 84 });
}

const answer = (s: Sharing) => run(s, { type: 'answered', today: TODAY });
const check = (s: Sharing) => run(s, { type: 'check' }, { type: 'checked', today: TODAY });

describe('sharing and stopping', () => {
  it('shares only once confirmed, and stops back to the saved date', () => {
    const asked = run(due, { type: 'ask', act: 'share' });
    expect(run(asked, { type: 'keep' })).toEqual(due);

    const on = answer(pressed(due, 'share'));
    expect(on).toMatchObject({ sharedOn: TODAY, asking: null, said: 'shared' });

    const off = answer(pressed(on, 'stop'));
    expect(off).toMatchObject({ sharedOn: null, by: SHARE_DUE, said: 'stopped' });
  });

  it('takes no second press, and no way out, while it is sent', () => {
    const sending = pressed(due, 'share');
    expect(run(sending, { type: 'send', seated: 1 })).toBe(sending);
    expect(run(sending, { type: 'ask', act: 'stop' })).toBe(sending);
    expect(run(sending, { type: 'keep' })).toBe(sending);
  });

  it.each([
    ['share', due],
    ['stop', shared],
  ] as const)('keeps the last state when %s fails, and tries again', (act, from) => {
    const failed = answer(pressed(from, act, 'failed'));
    expect(failed).toMatchObject({ sharedOn: from.sharedOn, asking: act, failed: true });

    const again = answer(run(failed, { type: 'send', seated: 84 }));
    expect(again.sharedOn == null).toBe(act === 'stop');
  });

  it('offers nothing more once refused', () => {
    const refused = answer(pressed(due, 'share', 'refused'));
    expect(refused).toMatchObject({ sharedOn: null, refused: true, asking: null });
    expect(run(refused, { type: 'ask', act: 'share' })).toBe(refused);
  });
});

describe('an answer that was lost', () => {
  it('takes neither act until a check says what the server has', () => {
    const unsure = answer(pressed(due, 'share', 'lostDone'));
    expect(unsure).toMatchObject({ stage: 'unsure', asking: null, sharedOn: null });
    expect(run(unsure, { type: 'ask', act: 'share' })).toBe(unsure);
    expect(run(unsure, { type: 'send', seated: 84 })).toBe(unsure);
    expect(check(unsure)).toMatchObject({ stage: 'known', sharedOn: TODAY });
  });

  it.each([
    ['share', due, 'lostNot', null],
    ['stop', shared, 'lostDone', null],
    ['stop', shared, 'lostNot', shared.sharedOn],
  ] as const)('%s, checked: the server’s state', (act, from, lost, sharedOn) => {
    expect(check(answer(pressed(from, act, lost))).sharedOn).toBe(sharedOn);
  });

  it('keeps the check when the check fails', () => {
    const still = check({ ...answer(pressed(due, 'share', 'lostDone')), checksLost: 1 });
    expect(still).toMatchObject({ stage: 'unsure', still: true, sharedOn: null });
    expect(check(still).sharedOn).toBe(TODAY);
  });
});

describe('Tell guests', () => {
  it('is offered after a confirmed share, and left in the banner after a found one', () => {
    const sending = pressed(due, 'share');
    expect(noticeAfter(sending, answer(sending))).toBe('offer');

    const lost = pressed(due, 'share', 'lostDone');
    const unsure = answer(lost);
    expect(noticeAfter(lost, unsure)).toBeNull();
    expect(noticeAfter({ ...unsure, stage: 'checking' }, check(unsure))).toBe('leave');
  });

  it('is not offered with nobody seated or after a failure, and goes when sharing stops', () => {
    const nobody = { ...pressed(due, 'share'), seated: 0 };
    expect(noticeAfter(nobody, answer(nobody))).toBeNull();
    const fails = pressed(due, 'share', 'failed');
    expect(noticeAfter(fails, answer(fails))).toBeNull();
    const stops = pressed(shared, 'stop');
    expect(noticeAfter(stops, answer(stops))).toBe('drop');
  });

  it('counts the guests the question named', () => {
    expect(tablesChange(84).figures).toMatchObject({ count: 84, email: 80 });
  });
});

describe('the counts', () => {
  it.each([
    ['landscape', 84, 12],
    ['phone', 93, 3],
  ] as const)('on %s are the plan’s', (layout, seated, unseated) => {
    expect(shareCounts(startOf(null, layout))).toEqual({ seated, unseated });
    expect(shareCounts(oneUnseated(startOf(null, layout)))).toEqual({ seated: 95, unseated: 1 });
    expect(shareCounts(startOf('everyoneSeated', layout))).toEqual({ seated: 96, unseated: 0 });
  });

  it('read one and several', () => {
    expect(W.askUnseated(1)).toMatch(/^1 guest who is coming doesn’t have a seat yet\./);
    expect(W.askUnseated(12)).toMatch(/^12 guests who are coming don’t have a seat yet\./);
  });
});

describe('the milestone', () => {
  const now = new Date(CLOCKS.reader);

  it('is due at the end of Share by, done once shared, and absent without a date', () => {
    const [open] = shareMilestones(due, ZONE);
    expect(open).toMatchObject({ title: 'Share tables', at: '2026-11-04T23:59:00.000Z' });
    expect(nextUp(shareMilestones(due, ZONE), now)).toEqual(open);

    expect(shareMilestones(shared, ZONE)[0]).toMatchObject({ title: 'Tables shared', done: true });
    expect(nextUp(shareMilestones(shared, ZONE), now)).toBeNull();
    expect(shareMilestones(sharingOf('shareNoDate'), ZONE)).toEqual([]);
  });

  it('comes back with its date after stopping', () => {
    const back = answer(pressed(shared, 'stop'));
    expect(shareMilestones(back, ZONE)).toEqual(shareMilestones(due, ZONE));
  });

  it('has passed only while nothing is shared', () => {
    expect(isPassed(sharingOf('sharePassed'), TODAY)).toBe(true);
    expect(isPassed(due, TODAY)).toBe(false);
    expect(isPassed({ by: '2026-11-02', sharedOn: TODAY }, TODAY)).toBe(false);
    expect(shareDay(SHARE_DUE)).toBe('Wed, Nov 4');
  });

  describe('as a row in Needs you', () => {
    const manages = readerOf(null);
    const rowsOf = (s: Sharing, permissions: readonly string[]) =>
      needRows(shareMilestones(s, ZONE), permissions, now, ZONE, 'en', i18n.t).map(
        ({ title }) => title,
      );

    it('needs seating.manage', () => {
      expect(rowsOf(due, manages)).toEqual(['Share tables']);
      expect(rowsOf(due, readerOf('needsYouReadOnly'))).toEqual([]);
    });

    it('goes once the tables are shared', () => {
      expect(rowsOf(shared, manages)).toEqual([]);
    });

    it('goes once sharing is refused, and only seating.manage with it', () => {
      const refused = answer(pressed(due, 'share', 'refused'));
      expect(rowsOf(refused, permissionsAfter(refused, manages))).toEqual([]);
      expect(permissionsAfter(refused, manages)).toEqual(
        manages.filter((one) => one !== 'seating.manage'),
      );
      expect(permissionsAfter(due, manages)).toBe(manages);
    });
  });
});

describe('the states', () => {
  it('are each a board, under a name no Seating state has', () => {
    for (const { state, href } of SHARE_BOARDS) {
      expect(shareStateOf(state)).toBe(state);
      expect(seatingStateOf(state)).toBeNull();
      expect(href.includes('area=seating')).toBe(shareStart(state).on === 'seating');
    }
    expect(shareStateOf('plan')).toBeNull();
    expect(shareStateOf(undefined)).toBeNull();
  });
});
