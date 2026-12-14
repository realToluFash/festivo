import { describe, expect, it } from 'vitest';

import {
  CREDITS_STATES,
  CW,
  type AskState,
  answerAsk,
  bannerAsk,
  beforeWarning,
  creditsStart,
  nextShort,
  pressAsk,
  remindersWarning,
  rowMarks,
} from './CreditsWarning.ts';

const READY: AskState = { ask: 'ready', pressed: null };

describe('the credits warning in the app (sc-163882)', () => {
  it('words the banner as the web’s demo does', () => {
    expect(CW.title('Reminders to answer')).toBe('Not enough credits for Reminders to answer');
    expect(remindersWarning().count).toBe(128);
    expect(CW.text(remindersWarning().date, remindersWarning().count)).toBe(
      'It sends on Thursday, Dec 10 at 10:00 and its SMS and WhatsApp messages need about 128 credits. Email goes either way.',
    );
    expect(CW.text('Friday, Dec 18 at 10:00', 1)).toContain('about 1 credit.');
    expect(CW.inApp).toBe('Credits cannot be added in the app.');
  });

  it('counts Before you come’s one send from the sample', () => {
    expect(beforeWarning().count).toBeGreaterThan(0);
    expect(beforeWarning().date).toBe('Friday, Dec 18 at 10:00');
  });

  it('marks each warned row with its date', () => {
    expect(rowMarks([remindersWarning('2026-12-11')])).toEqual({
      reminders: 'Not enough credits to send on Friday, Dec 11 at 10:00',
    });
  });

  it('lets one ask cover every banner, announced on the pressed one only', () => {
    const asking = pressAsk(READY, 'before');

    expect(pressAsk(asking, 'reminders')).toBe(asking);
    expect(bannerAsk(asking, 'reminders')).toMatchObject({ kind: 'button', inert: true });

    const sent = answerAsk(asking, true);

    expect(bannerAsk(sent, 'before')).toEqual({ kind: 'sent', announced: true });
    expect(bannerAsk(sent, 'reminders')).toEqual({ kind: 'sent', announced: false });
  });

  it('shows Not sent under the pressed banner only, cleared by any press', () => {
    const failed = answerAsk(pressAsk(READY, 'before'), false);

    expect(bannerAsk(failed, 'reminders')).toMatchObject({ failed: false });
    expect(bannerAsk(failed, 'before')).toMatchObject({ failed: true });
    expect(bannerAsk(pressAsk(failed, 'reminders'), 'before')).toMatchObject({ failed: false });
  });

  it('starts every state, and brings the sends that fall short in send order', () => {
    for (const state of CREDITS_STATES) expect(creditsStart(state)).toBeDefined();
    expect(nextShort([])?.key).toBe('reminders');
    expect(nextShort([remindersWarning()])?.key).toBe('before');
    expect(nextShort([remindersWarning(), beforeWarning()])).toBeNull();
  });

  it('past the hourly limit, says when under the pressed banner only (sc-171229)', () => {
    const two = creditsStart('creditsWarningTwoAskLimited');

    expect(creditsStart('creditsWarningAskLimited')).toMatchObject({
      limited: true,
      ask: 'failed',
      pressed: 'reminders',
    });
    expect(two).toMatchObject({ limited: true, ask: 'failed', pressed: 'before' });
    expect(bannerAsk(two, 'before')).toMatchObject({ failed: true });
    expect(bannerAsk(two, 'reminders')).toMatchObject({ failed: false });
    expect(creditsStart('creditsWarningAskFailed').limited).not.toBe(true);
    expect(CW.notSent(Date.parse('2026-12-14T10:27:00Z'))).toMatch(
      /^Not sent\. Try again at \d\d:\d\d\.$/u,
    );
    expect(CW.notSent(null)).toBe('Not sent. Try again in a moment.');
  });

  it('has the web’s states, the one-owner confirmation and the bell on a muted event among them', () => {
    expect(CREDITS_STATES).toHaveLength(17);
    expect(creditsStart('creditsWarningAskedOne')).toMatchObject({ ask: 'sent', owners: 1 });
    expect(CW.asked(1)).toBe('The owner has been sent the link to Plan and billing.');
    expect(creditsStart('creditsWarningBell').bellMuted).not.toBe(true);
    expect(creditsStart('creditsWarningBellMuted').bellMuted).toBe(true);
  });
});
