import { describe, expect, it } from 'vitest';

import { STARTS as WRITE_STARTS } from '../writeToGuests/writeStates.ts';
import { inboxOf, peopleOf, tabOf } from './automaticInbox.ts';
import { beforeSent, press, settle, startLive } from './automaticPaid.ts';
import { STARTS, STATE_KEYS } from './automaticStates.ts';

const setupOf = (key: (typeof STATE_KEYS)[number]) => STARTS[key]().setup;

describe('the Messages tab behind the timeline', () => {
  it('keeps the tab’s own sample until something has gone by itself', () => {
    const later = STATE_KEYS.filter((key) => inboxOf(setupOf(key)) != null);

    expect(later).toEqual([
      'before-sent',
      'example-nobody',
      'whatsapp-follow-up',
      'off-at-once',
      'closed-view-only',
      'before-sent-to-all',
      ...STATE_KEYS.filter((key) => STARTS[key]().who != null),
    ]);
  });

  it('puts what has gone in Done, the last first, each day in a row of its own', () => {
    const rows = (key: (typeof STATE_KEYS)[number]) =>
      inboxOf(setupOf(key))?.done.map((gone) =>
        gone.kind === 'shuttle'
          ? 'shuttle'
          : `${gone.message} ${gone.reach.day} ${gone.reach.reached}/${gone.reach.total} ${gone.by.join('+')}`,
      );

    expect(rows('before-sent')).toEqual([
      'before 2026-11-04 65/66 email+sms+whatsapp',
      'reminders 2026-11-03 12/12 email+sms',
      'shuttle',
    ]);
    expect(rows('whatsapp-follow-up')).toEqual(['reminders 2026-10-28 25/26 email+sms']);
    expect(inboxOf(setupOf('whatsapp-follow-up'))?.scheduled).toBe(true);
    expect(inboxOf(setupOf('example-nobody'))?.scheduled).toBe(false);
  });

  it('opens on the morning Write to guests does, before Shuttle times is written', () => {
    const waiting = (key: (typeof STATE_KEYS)[number]) =>
      WRITE_STARTS[tabOf(setupOf(key))]().flow.messages.map(({ written }) => written.title);

    expect(tabOf(setupOf('messages'))).toBe('messages');
    expect([waiting('messages'), waiting('no-date-far-off'), waiting('draft')]).toEqual([
      [],
      [],
      [],
    ]);
    expect(waiting('few-credits')).toEqual(['Shuttle times']);
  });

  it('counts the event’s own guests as a state has changed them', () => {
    const coming = (key: (typeof STATE_KEYS)[number]) =>
      peopleOf(setupOf(key)).filter(({ standing }) => standing === 'coming').length;

    expect([coming('messages'), coming('before-sent')]).toEqual([64, 66]);
  });

  it('leaves what a message reached as it was when its texts are turned off after it', () => {
    const setup = setupOf('before-sent');
    const after = settle(press(startLive(setup), 'beforeTexts'), 'beforeTexts').setup;

    expect(after.switches.beforeTexts).toBe(false);
    expect(beforeSent(after)).toEqual(beforeSent(setup));
  });
});
