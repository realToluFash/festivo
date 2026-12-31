import { describe, expect, it } from 'vitest';

import { type Act, reduce, startFlow } from '../automaticMessages/automaticFlow.ts';
import { channelsGone, countOf } from '../automaticMessages/automaticPaid.ts';
import { whoPageOf } from '../automaticMessages/automaticWho.ts';
import type { WhoAct } from '../automaticMessages/automaticWhoFlow.ts';
import { formsOf, resendWords } from '../automaticMessages/automaticResend.ts';
import { speechIn } from '../automaticMessages/automaticWords.ts';
import { automaticOf } from './writeAutomatic.ts';
import { type Flow, type Message, type Written, reduce as write, sent } from './writeFlow.ts';
import { reportOf } from './writeReport.ts';
import { EVERYONE } from './writeRules.ts';
import { EVENT, TITLE } from './writeSample.ts';
import { COMING, STARTS } from './writeStates.ts';

const start = STARTS['counting']();
const JIDE = 'jide-akintola';

function opened(part: Partial<Written>, balance = start.flow.balance, sends = true) {
  const flow: Flow = { ...start.flow, balance };
  const [counting] = flow.messages;
  if (counting == null) throw new Error('nothing counts down');
  const written: Written = { ...counting.written, ...part };
  const { message, used } = sent(flow, { ...counting, written });
  const report = reportOf(flow, message, EVENT, 'en', message.written.title);
  if (report == null) throw new Error('nothing went');
  const page = startFlow(automaticOf({ ...start, sends }));

  return {
    message,
    flow: { ...flow, balance: balance - used, messages: [message] },
    who: reduce(page, { do: 'report', sent: report }),
  };
}

function read({ message, who }: { message: Message; who: ReturnType<typeof opened>['who'] }) {
  const { setup } = who.live;
  const page = whoPageOf(speechIn('en'), setup, 'written', who.who?.picked ?? null);

  return {
    title: page?.title,
    under: page?.under,
    reached: page?.reached,
    agrees: [message.reached, countOf(setup, setup.written).reached],
    left: page?.groups.flatMap(({ words, guests }) =>
      guests.map(({ name, lines }) => [words, name, lines.map(({ word }) => word).join(', ')]),
    ),
    foot: page?.foot,
  };
}

describe('who one sent message reached', () => {
  it('is of that message: its own title, guests, channels and time', () => {
    const { agrees, ...page } = read(opened({}));

    expect(page).toEqual({
      title: TITLE,
      under: 'To Coming · Email · Sat 24 Oct, 09:40',
      reached: 'Reached 63 of 64',
      left: [['No email or phone', 'Jide Akintola', 'No email address, No phone number']],
      foot: null,
    });
    expect(agrees).toEqual([63, 63]);
  });

  it.each([
    ['everybody by email', { to: EVERYONE }, 6],
    ['texts with some credits', { to: COMING, channels: ['sms'] }, 6],
    ['texts with none', { to: COMING, channels: ['sms'] }, 0],
    ['email and WhatsApp', { to: EVERYONE, channels: ['email', 'whatsapp'] }, 6],
    ['WhatsApp alone', { to: COMING, channels: ['whatsapp'] }, 6],
    ['their page alone', { to: COMING, channels: [] }, 6],
  ] satisfies [string, Partial<Written>, number][])(
    'counts as the message does: %s',
    (_, part, credits) => {
      const { agrees, left } = read(opened(part, credits));

      expect(agrees[1]).toBe(agrees[0]);
      expect(left).toHaveLength(opened(part, credits).message.people - (agrees[0] ?? 0));
    },
  );

  it('gives each guest’s own reason', () => {
    const { left = [] } = read(opened({ to: EVERYONE }));

    expect(left).toContainEqual(['No email address', 'Fatima Sesay', 'No email address']);
    expect(left).toContainEqual([
      'No email or phone',
      'Jide Akintola',
      'No email address, No phone number',
    ]);
    expect(left.find(([, name]) => name === 'Nadia Haddad')?.[0]).toBe('Opted out');
    const texts = read(opened({ channels: ['sms'] }, 0)).left ?? [];
    expect(texts.filter(([group]) => group === 'Held')).toHaveLength(58);
    const page = read(opened({ channels: [] }));
    expect(new Set(page.left?.map(([group]) => group))).toEqual(new Set(['On their page only']));
    expect(page.under).toBe('To Coming · Sat 24 Oct, 09:40');
  });

  it('offers a resend where another channel would tell somebody, and only to who may send', () => {
    expect(read(opened({ channels: ['sms'] })).foot).toBe('resend');
    expect(read(opened({ channels: ['sms'] }, 6, false)).foot).toBe('readOnly');
  });

  it('starts a resend by email where the message told nobody', () => {
    const resend = (channels: Written['channels']) => {
      const { who } = opened({ channels });

      return reduce(who, { do: 'who', act: { do: 'resend' } }).who?.resend?.ticked;
    };

    expect(resend([])).toEqual(['email']);
    expect(resend(['sms'])).toEqual(['email', 'sms', 'whatsapp']);
  });

  it('sends again as many texts as there are credits for, the rest wait, and it keeps the channels it first went by', () => {
    const { message, flow, who } = opened({ channels: [] }, 6);
    const press = (now: typeof who, pressed: WhoAct) => {
      const next = reduce(now, { do: 'who', act: pressed });
      const { resend, waits } = next.who ?? {};

      return reduce(next, {
        do: 'who',
        act: { do: 'comes', key: (resend?.waits ?? waits)?.key ?? -1 },
      });
    };
    const review = press(press(who, { do: 'resend' }), { do: 'tick', channel: 'sms' });
    const { says, saying = -1 } = review.who?.resend ?? {};
    if (says == null) throw new Error('there is no review');
    expect(resendWords(speechIn('en'), says, null).cost).toEqual([
      'Texts use 6 credits.',
      'Email goes either way.',
      '52 SMS messages will wait for credits.',
    ]);

    const { live } = press(review, { do: 'sendAll', saying });
    const { written, credits } = live.setup;
    expect(channelsGone(live.setup, written)).toEqual([]);
    const { reached } = countOf(live.setup, written);
    const after = write(flow, { do: 'heard', id: message.id, outcome: written, reached, credits });
    expect(credits).toBe(0);
    expect(after.balance).toBe(0);
    expect(after.messages.find(({ id }) => id === message.id)?.waits).toHaveLength(52);
  });

  it('takes no room for the names of everybody a resend goes to', () => {
    const { who } = opened({ channels: [] });
    const { guests } = who.live.setup;
    const named = formsOf(speechIn('en'), 'written', who.live.setup).map(
      ({ people }) => guests.filter(({ name }) => people.join().includes(name)).length,
    );

    expect(named.length).toBeGreaterThan(8);
    expect(Math.max(...named)).toBeLessThanOrEqual(4);
  });

  it('counts a guest marked as told in person', () => {
    const { message, who } = opened({});
    const acts: Act[] = [
      { do: 'who', act: { do: 'press', pressed: 'tell', guest: JIDE } },
      { do: 'back' },
    ];
    const left = acts.reduce(reduce, who);

    expect(left.who).toBeNull();
    expect(read({ message, who: left })).toMatchObject({ reached: 'Reached 64 of 64' });
  });
});
