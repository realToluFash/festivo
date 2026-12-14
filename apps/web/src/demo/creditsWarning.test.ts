import { describe, expect, it } from 'vitest';

import { AW } from './automaticMessages.ts';
import {
  CREDITS_WARNING_STATES,
  type AskState,
  answerAsk,
  arrive,
  askFailedOf,
  askedOf,
  bannerAsk,
  beforeWarning,
  bellLineOf,
  pressAsk,
  remindersSendCredits,
  remindersWarning,
  rowMarkOf,
  sendsAt,
  textOf,
  titleOf,
  warnStartOf,
} from './creditsWarning.ts';

const READY: AskState = { ask: 'ready', pressed: null };

describe('the warning’s words (sc-163882)', () => {
  it('counts one send only: the banner’s 133 against the row’s 268', () => {
    expect(remindersSendCredits('2026-12-10')).toBe(133);
    expect(textOf(remindersWarning())).toBe(
      'It sends on Thursday, Dec 10 at 10:00 and its SMS and WhatsApp messages need about 133 credits. Email goes either way.',
    );
  });

  it('names the automatic message in the banner and bell title, and the event in the bell line', () => {
    expect(titleOf(beforeWarning())).toBe(`Not enough credits for ${AW.before}`);
    expect(bellLineOf(remindersWarning(), 'The wedding')).toBe(
      'The wedding · sends on Thursday, Dec 10 at 10:00',
    );
  });

  it('marks the row with the date and no count', () => {
    expect(rowMarkOf(remindersWarning('2026-12-11'))).toBe(
      'Not enough credits to send on Friday, Dec 11 at 10:00',
    );
  });

  it('says one credit in the singular', () => {
    expect(textOf({ ...remindersWarning(), count: 1 })).toContain('about 1 credit.');
  });

  it('words the date as weekday, month, day and 24-hour time', () => {
    expect(sendsAt('2026-12-18')).toBe('Friday, Dec 18 at 10:00');
  });

  it('follows how many owners there are', () => {
    expect(askedOf(1)).toBe('The owner has been sent the link to Plan and billing.');
    expect(askedOf(2)).toBe('The owners have been sent the link to Plan and billing.');
  });
});

describe('one ask covers every banner (pm, #164632)', () => {
  it('sends nothing more from another banner while an ask is under way', () => {
    const asking = pressAsk(READY, 'before');

    expect(asking).toEqual({ ask: 'asking', pressed: 'before' });
    expect(pressAsk(asking, 'reminders')).toBe(asking);
    expect(bannerAsk(asking, 'reminders')).toEqual({
      kind: 'button',
      busy: false,
      inert: true,
      failed: false,
    });
  });

  it('shows the confirmation on every banner, announced on the pressed one only', () => {
    const sent = answerAsk(pressAsk(READY, 'before'), true);

    expect(bannerAsk(sent, 'before')).toEqual({ kind: 'sent', announced: true });
    expect(bannerAsk(sent, 'reminders')).toEqual({ kind: 'sent', announced: false });
    expect(pressAsk(sent, 'reminders')).toBe(sent);
  });

  it('shows Not sent under the pressed banner only, and every banner keeps its button', () => {
    const failed = answerAsk(pressAsk(READY, 'before'), false);

    expect(bannerAsk(failed, 'before')).toMatchObject({ kind: 'button', failed: true });
    expect(bannerAsk(failed, 'reminders')).toMatchObject({ kind: 'button', failed: false });
  });

  it('clears Not sent when Ask an owner is pressed on any banner', () => {
    const failed: AskState = { ask: 'failed', pressed: 'before' };
    const again = pressAsk(failed, 'reminders');

    expect(bannerAsk(again, 'before')).toMatchObject({ kind: 'button', failed: false });
  });

  it('gives a banner arriving after the ask the confirmation too', () => {
    const start = warnStartOf('creditsWarningAsked');
    const warnings = arrive(start?.warnings ?? []);

    expect(warnings.map((one) => one.key)).toEqual(['reminders', 'before']);
    expect(bannerAsk(start ?? READY, 'before')).toEqual({ kind: 'sent', announced: false });
  });
});

describe('past the hourly limit (sc-171229)', () => {
  it('says the minute a 429 named, and in a moment when it named none', () => {
    const at = Date.UTC(2026, 11, 14, 10, 27);

    expect(askFailedOf(at)).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
    expect(askFailedOf(null)).toBe('Not sent. Try again in a moment.');
  });

  it('opens Not sent under the pressed banner only, with two banners as with one', () => {
    const one = warnStartOf('creditsWarningAskLimited');
    const two = warnStartOf('creditsWarningTwoAskLimited');

    expect(one).toMatchObject({ limited: true, ask: 'failed', pressed: 'reminders' });
    expect(two).toMatchObject({ limited: true, ask: 'failed', pressed: 'before' });
    expect(bannerAsk(two ?? READY, 'before')).toMatchObject({ failed: true });
    expect(bannerAsk(two ?? READY, 'reminders')).toMatchObject({ failed: false });
    expect(warnStartOf('creditsWarningAskFailed')?.limited).toBe(false);
  });
});

describe('the states', () => {
  it('every state starts somewhere, Reminders to answer first, as it sends first', () => {
    for (const { key } of CREDITS_WARNING_STATES) {
      const start = warnStartOf(key);

      expect(start).not.toBeNull();
      if (start != null && start.warnings.length > 0)
        expect(start.warnings[0]?.key).toBe('reminders');
    }
  });

  it('keeps the warning with its new date when the send moves', () => {
    expect(warnStartOf('creditsWarningMoved')?.warnings[0]?.date).toBe('Friday, Dec 11 at 10:00');
  });

  it('opens Ask an owner for a member without billing.manage and Add credits for the Owner', () => {
    expect(warnStartOf('creditsWarning')?.way).toBe('add');
    expect(warnStartOf('creditsWarningTwoAsk')?.way).toBe('ask');
    expect(warnStartOf(null)).toBeNull();
  });

  it('opens the bell on a muted event with the warnings marked Muted', () => {
    expect(warnStartOf('creditsWarningBell')).toMatchObject({ bell: true, bellMuted: false });
    expect(warnStartOf('creditsWarningBellMuted')).toMatchObject({ bell: true, bellMuted: true });
  });
});
