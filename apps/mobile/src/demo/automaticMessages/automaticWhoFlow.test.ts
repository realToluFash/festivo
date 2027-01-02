import { describe, expect, it } from 'vitest';

import { CHANNELS } from '../writeToGuests/writeRules.ts';
import { type Act, type Flow, reduce, startFlow } from './automaticFlow.ts';
import { beforeSent } from './automaticPaid.ts';
import { STARTS, type StateKey } from './automaticStates.ts';
import { type Who, type WhoAct, canBeChosen, isHeld } from './automaticWhoFlow.ts';

const ABIODUN = 'abiodun-salako';

const TICKS = [1, 2, 3, 4, 5, 6, 7].map((bits) =>
  CHANNELS.filter((_, index) => (bits & (1 << index)) !== 0),
);

const run = (flow: Flow, ...acts: readonly (Act | WhoAct)[]): Flow =>
  acts.reduce<Flow>((was, one) => reduce(was, isWho(one) ? { do: 'who', act: one } : one), flow);
const WHO = [
  'press',
  'notNow',
  'resend',
  'resendBack',
  'tick',
  'sendAll',
  'comes',
  'namesAll',
  'show',
];
const isWho = (one: Act | WhoAct): one is WhoAct => 'receipt' in one || WHO.includes(one.do);
const open = (key: StateKey) => startFlow(STARTS[key]());
/** The answer to what is on its way now. */
const answered = (flow: Flow): Flow =>
  run(flow, { do: 'comes', key: (flow.who?.resend?.waits ?? flow.who?.waits)?.key ?? -1 });
const REVIEWED = (Object.keys(STARTS) as StateKey[]).filter(
  (key) => run(open(key), { do: 'resend' }).who?.resend != null,
);
const send = (flow: Flow): Flow =>
  run(flow, { do: 'sendAll', saying: flow.who?.resend?.saying ?? -1 });
const reachedIn = ({ live }: Flow) => beforeSent(live.setup);
function resendIn({ who }: Flow): Who {
  if (who == null) throw new Error('it is not open');

  return who;
}
const goneAgain = ({ live }: Flow) =>
  live.setup.went.find(({ message }) => message === 'before')?.again ?? [];

describe('a guest’s own send', () => {
  const press = { do: 'press', pressed: 'send', guest: ABIODUN } as const;

  it('goes once, however often it is pressed', () => {
    const pressed = run(open('who-address-added'), press, press);
    const after = answered(pressed);

    expect(pressed.reads).toBe(1);
    expect(goneAgain(pressed)).toEqual([]);
    expect(goneAgain(after)).toMatchObject([{ guest: ABIODUN, channel: 'email' }]);
    expect(goneAgain(run(after, press, { do: 'comes', key: 1 }))).toHaveLength(1);
    expect(after.whoLanded).toEqual({ pressed: 'send', guest: ABIODUN, went: true });
  });

  it('is not there after Not now, nor for a guest it was not offered for', () => {
    const later = run(open('who-address-added'), { do: 'notNow' });

    expect(later.who?.offers).toBeNull();
    expect(run(later, press).who?.waits).toBeNull();
    expect(run(open('who'), press).who?.waits).toBeNull();
  });

  it('says so and stays pressed for where it does not go, and goes the next time', () => {
    const refused = answered(run(open('who-refuses'), press));

    expect(refused.who).toMatchObject({ refused: ABIODUN, offers: ABIODUN, waits: null });
    expect(goneAgain(refused)).toEqual([]);
    expect(goneAgain(answered(run(refused, press)))).toHaveLength(1);
  });

  it.each([{ do: 'back' }, { do: 'messages' }, { do: 'open' }] as const)(
    'still goes where the page is left meanwhile (%o), and nobody is told of it',
    (leaves) => {
      const left = run(open('who-address-added'), press, leaves);

      expect(left.who).toBeNull();
      expect(left.whoLanded).toBeNull();
      expect(goneAgain(left)).toHaveLength(1);
      expect(run(left, { do: 'comes', key: 1 })).toEqual(left);
    },
  );
});

describe('marked as told', () => {
  it('counts the guest as reached, and Undo takes it back', () => {
    const flow = open('who');
    const told = answered(run(flow, { do: 'press', pressed: 'tell', guest: ABIODUN }));
    const undone = answered(run(told, { do: 'press', pressed: 'untell', guest: ABIODUN }));

    expect([flow, told, undone].map((one) => reachedIn(one)?.reached)).toEqual([65, 66, 65]);
  });

  it('is nothing a member who only looks can do', () => {
    const flow = open('who-view-only');

    expect(run(flow, { do: 'press', pressed: 'tell', guest: ABIODUN })).toEqual(flow);
    expect(run(open('who-view-only'), { do: 'resend' }).who?.resend).toBeNull();
  });

  it('keeps the filter that was picked, until its own group has nobody left', () => {
    const tellWith = (show: 'notReached' | 'noEmail') => {
      const flow = run(open('who'), { do: 'filter' }, { do: 'show', show });
      expect([flow.layer, flow.who?.picked]).toEqual([null, show]);

      return answered(run(flow, { do: 'press', pressed: 'tell', guest: ABIODUN })).who?.picked;
    };

    expect([tellWith('notReached'), tellWith('noEmail')]).toEqual(['notReached', 'everyone']);
  });
});

describe('the review of a resend', () => {
  it('drops a Send that overlaps a recount, or was held across it', () => {
    const flow = open('resend');
    const counting = run(flow, { do: 'tick', channel: 'sms' });
    const counted = answered(counting);

    expect(counting.who?.resend?.says.people).toHaveLength(2);
    expect(send(counting)).toEqual(counting);
    expect(counted.who?.resend?.says.people).toHaveLength(1);
    expect(run(counted, { do: 'sendAll', saying: 0 })).toEqual(counted);
    expect(send(counted).who?.resend?.waits?.for).toBe('check');
  });

  it('takes the answer to the last tick alone', () => {
    const once = run(open('resend'), { do: 'tick', channel: 'sms' });
    const twice = run(once, { do: 'tick', channel: 'whatsapp' });

    expect(run(twice, { do: 'comes', key: once.reads })).toEqual(twice);
    expect(answered(twice).who?.resend?.says.ticked).toEqual(['email', 'whatsapp']);
  });

  it('keeps the last channel that still tells somebody', () => {
    const email = answered(run(open('resend'), { do: 'tick', channel: 'sms' }));

    expect(run(email, { do: 'tick', channel: 'email' })).toEqual(email);
  });

  it('sends once to whom it said, and takes the credits it said', () => {
    const flow = open('resend');
    const sending = send(send(flow));
    const sent = answered(sending);

    expect(sending.reads).toBe(1);
    expect(sent.who?.resend).toBeNull();
    expect(goneAgain(sent).map(({ guest, channel }) => [guest, channel])).toEqual([
      ['adaora-nnamdi', 'email'],
      ['alhaji-musa-bello', 'sms'],
    ]);
    expect(sent.live.setup.credits).toBe(flow.live.setup.credits - 1);
    expect(sent.whoLanded).toEqual({ pressed: 'sendAll', count: 2 });
  });

  it.each([
    [
      'resend-people-change',
      { added: ['Abiodun Salako'], removed: ['Adaora Nnamdi'], was: null },
      1,
    ],
    ['resend-cost-changes', { added: [], removed: [], was: 1 }, 2],
    ['resend-both-change', { added: ['Abiodun Salako'], removed: ['Adaora Nnamdi'], was: 1 }, 2],
    [
      'resend-two-change',
      {
        added: ['Abiodun Salako', 'André Moreau'],
        removed: ['Adaora Nnamdi', 'Alhaji Musa Bello'],
        was: 1,
      },
      2,
    ],
  ] as const)(
    'sends nothing where the last check differs (%s), until a fresh press',
    (key, found, uses) => {
      const flow = open(key);
      const changed = answered(send(flow));

      expect(changed.who?.resend).toMatchObject({ found, says: { uses }, waits: null, saying: 1 });
      expect(goneAgain(changed)).toEqual([]);
      expect(changed.live.setup.credits).toBe(flow.live.setup.credits);
      expect(run(changed, { do: 'sendAll', saying: 0 })).toEqual(changed);
      expect(new Set(goneAgain(answered(send(changed))).map(({ guest }) => guest)).size).toBe(2);
    },
  );

  it.each(REVIEWED)(
    'either sends or says what the last check found, whichever channels are ticked (%s)',
    (key) => {
      const review = run(open(key), { do: 'resend' });
      for (const ticked of TICKS) {
        const more = CHANNELS.filter((one) => !review.who?.resend?.ticked.includes(one));
        const rest = CHANNELS.filter((one) => !ticked.includes(one));
        const picked = [...more, ...rest].reduce(
          (was, channel) => answered(run(was, { do: 'tick', channel })),
          review,
        );
        const after = answered(send(picked));

        expect(picked.who?.resend?.waits).toBeNull();
        expect(after.who?.resend?.found != null || after.whoLanded?.pressed === 'sendAll').toBe(
          true,
        );
      }
    },
  );

  it.each([
    ['resend-people-changed', 'resend-people-change'],
    ['resend-cost-changed', 'resend-cost-changes'],
    ['resend-both-changed', 'resend-both-change'],
    ['resend-nobody', 'resend-nobody-left'],
    ['resend-two-each', 'resend-two-change'],
    ['resend-counted', 'resend-five'],
  ] as const)('opens %s on what the last check of %s finds', (checked, before) => {
    expect(open(checked).who?.resend).toEqual(answered(send(open(before))).who?.resend);
  });

  it('keeps the room it opened with through a check, and takes it again only where Send is gone', () => {
    const roomIn = (key: StateKey) => {
      const flow = open(key);
      const after = answered(send(flow));

      return [flow, after].map(({ live, who }) => who?.resend?.opened === live.setup);
    };

    expect(roomIn('resend-five')).toEqual([true, false]);
    expect(roomIn('resend-nobody-left')).toEqual([true, true]);
  });

  it('stays open with nobody left to tell, and has nothing more to send', () => {
    const flow = answered(send(open('resend-nobody-left')));
    const resend = flow.who?.resend;

    expect(resend).toMatchObject({ says: { people: [] }, waits: null, saying: 1 });
    expect(resend?.found?.removed).toHaveLength(2);
    expect([goneAgain(flow), flow.whoLanded]).toEqual([[], null]);
    expect(send(flow)).toEqual(flow);
    expect(CHANNELS.some((channel) => isHeld(flow.live.setup, resendIn(flow), channel))).toBe(
      false,
    );
    expect(canBeChosen(flow.live.setup, resendIn(flow))).toBe(false);
  });

  it('counts again where another channel could tell one of those left', () => {
    const flow = open('resend-other-channel');
    const still = answered(run(flow, { do: 'tick', channel: 'whatsapp' }));
    const back = answered(run(flow, { do: 'tick', channel: 'sms' }));

    expect(flow.who?.resend?.says.people).toEqual([]);
    expect(canBeChosen(flow.live.setup, resendIn(flow))).toBe(true);
    expect(still.who?.resend?.says.people).toHaveLength(1);
    expect(back.who?.resend).toMatchObject({ found: null, says: { people: [{ by: ['sms'] }] } });
    expect(answered(send(back)).whoLanded).toEqual({ pressed: 'sendAll', count: 1 });
  });

  it('says once that nobody is left, though another channel is ticked that tells nobody', () => {
    const flow = answered(send(open('resend-nobody-left')));
    const again = answered(run(flow, { do: 'tick', channel: 'whatsapp' }));

    expect(again.who?.resend).toMatchObject({
      found: flow.who?.resend?.found,
      saying: 1,
      says: { ticked: ['email', 'sms', 'whatsapp'], people: [] },
    });
  });

  it('opens the lists over a review that has only their counts, and goes back to it as it was', () => {
    const flow = answered(send(open('resend-five')));
    const lists = run(flow, { do: 'lists' });

    expect(lists.layer).toEqual({ kind: 'lists' });
    expect([run(lists, { do: 'back' }), run(lists, { do: 'close' })]).toEqual([flow, flow]);
    for (const key of ['resend', 'resend-two-each', 'resend-cost-changed'] as const)
      expect(run(open(key), { do: 'lists' }).layer).toBeNull();
    expect(run(flow, { do: 'tick', channel: 'email' }, { do: 'lists' }).layer).toBeNull();
  });

  it('sends nothing where it is left before the check has come back', () => {
    const sending = send(open('resend'));
    const left = run(sending, { do: 'resendBack' });

    expect(left.who?.resend).toBeNull();
    expect(run(left, { do: 'comes', key: sending.reads })).toEqual(left);
    expect(run(sending, { do: 'back' }).who).toMatchObject({ resend: null });
  });

  it('forgets what had changed once other channels are ticked', () => {
    const changed = answered(send(open('resend-both-change')));

    expect(answered(run(changed, { do: 'tick', channel: 'email' })).who?.resend?.found).toBeNull();
  });
});

describe('the way back', () => {
  it('is a step at a time: the filter, the review, then the page it was opened from', () => {
    const review = run(open('who-several'), { do: 'resend' });
    const filter = run(open('who-from-card'), { do: 'filter' });

    expect(run(review, { do: 'back' }).who).toMatchObject({ resend: null });
    expect(run(filter, { do: 'back' })).toMatchObject({ layer: null, who: { from: 'timeline' } });
    expect(run(filter, { do: 'back' }, { do: 'back' })).toMatchObject({
      who: null,
      screen: 'timeline',
    });
    expect(run(open('who'), { do: 'back' })).toMatchObject({ who: null, screen: 'messages' });
  });
});
