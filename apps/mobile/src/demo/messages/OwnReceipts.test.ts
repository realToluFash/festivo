import { describe, expect, it } from 'vitest';

import {
  type Messages,
  type ReachedOf,
  ANSWER_SECONDS,
  COUNTDOWN_SECONDS,
  SENDING_SECONDS,
  ownThreads,
  reduce,
  sectionsOf,
  sameOpen,
  startOf,
} from './MessagesModel.ts';
import { flyingOf, ownRowLineOf, reachViewOf, reduceReach, resendOf } from './Reach.ts';
import { UNCONFIRMED_SECONDS } from './Unconfirmed.ts';

const FIRST = 'draft+0' as const;
const FOLLOW_UP = 'draft' as const;
const BOTH = [FIRST, FOLLOW_UP] as const;

type Step = Parameters<typeof reduceReach>[1];

const run = (m: Messages, ...steps: readonly Step[]) => steps.reduce(reduceReach, m);
const openOn = (of: ReachedOf): Step => ({ type: 'open', open: { kind: 'reached', of } });
const land = (m: Messages) => run(m, { type: 'landed', ats: flyingOf(m) });
const title = (m: Messages, of: ReachedOf) => reachViewOf(m, of).title;
const everyone = (m: Messages, of: ReachedOf) => reachViewOf({ ...m, filter: 'everyone' }, of);
const person = (m: Messages, of: ReachedOf, key: string) =>
  everyone(m, of)
    .groups.flatMap((group) => group.people)
    .find((one) => one.key === key);
const missed = (m: Messages, of: ReachedOf) =>
  reachViewOf({ ...m, filter: 'notReached' }, of).groups.flatMap((group) =>
    group.people.map((one) => one.name),
  );
const tick = (m: Messages, seconds: number): Messages =>
  Array.from({ length: seconds }).reduce<Messages>((now) => reduceReach(now, { type: 'tick' }), m);
const two = () => startOf('twoReceipts', false);

describe('each sent message keeps its own receipt after a follow-up (sc-205047)', () => {
  it('counts and lists each message’s own results, however often either is opened', () => {
    const m = run(two(), openOn(FIRST), { type: 'back' }, openOn(FOLLOW_UP), { type: 'back' });

    for (const now of [two(), m]) {
      expect(title(now, FIRST)).toBe('Reached 93 of 96');
      expect(title(now, FOLLOW_UP)).toBe('Reached 91 of 96');
      expect(missed(now, FIRST)).toEqual(['Tomás Ferreira', 'Priyanka Nair', 'Sophie Laurent']);
      expect(missed(now, FOLLOW_UP)).toEqual([
        'Tomás Ferreira',
        'Yuki Tanaka',
        'Amaka Eze',
        'Sophie Laurent',
        'Joaquín Ruiz',
      ]);
    }
    expect(m.open).toEqual({ kind: 'draft' });
  });

  it('opens each Who it reached on everyone, whatever the other was filtered to', () => {
    const filtered = run(two(), openOn(FIRST), { type: 'filter', filter: 'bounced' });
    const other = run(filtered, { type: 'back' }, openOn(FOLLOW_UP));

    expect(reachViewOf(other, FOLLOW_UP).filterOn).toBe('everyone');
  });

  it.each(BOTH)('marks and unmarks Sophie as told on %s alone', (of) => {
    const other = of === FIRST ? FOLLOW_UP : FIRST;
    const before = two();
    const marked = run(before, openOn(of), { type: 'markTold', key: 'sophie' });

    expect(reachViewOf(marked, of).parts[0]?.count).toBe(
      (reachViewOf(before, of).parts[0]?.count ?? 0) + 1,
    );
    expect(everyone(marked, other)).toEqual(everyone(before, other));

    const undone = run(marked, { type: 'undoTold', key: 'sophie' });
    expect(everyone(undone, of)).toEqual(everyone(before, of));
  });

  it.each(BOTH)('sends to Tomás again for %s alone once his address is fixed', (of) => {
    const other = of === FIRST ? FOLLOW_UP : FIRST;
    const reached = reachViewOf(two(), of).parts[0]?.count ?? 0;
    const fixed = run(two(), openOn(of), {
      type: 'fixed',
      key: 'tomas',
      address: 'tomas.ferreira@gmail.com',
    });
    expect(person(fixed, of, 'tomas')?.offer).toBe(true);
    expect(person(fixed, other, 'tomas')?.offer).toBe(true);

    const going = run(fixed, { type: 'sendAgain', key: 'tomas' });
    expect(flyingOf(going)).toEqual([`${of}.tomas`]);
    expect(title(going, of)).toBe(title(two(), of));

    const landed = land(going);
    expect(title(landed, of)).toBe(`Reached ${reached + 1} of 96`);
    expect(person(landed, of, 'tomas')?.lines[0]).toMatchObject({
      mark: 'delivered',
      word: 'Email · Delivered',
    });
    expect(title(landed, other)).toBe(title(two(), other));
    expect(person(landed, other, 'tomas')?.offer).toBe(true);
    expect(flyingOf(landed)).toEqual([]);
  });

  it.each([
    [FIRST, 3, 1, ['priyanka']],
    [FOLLOW_UP, 5, 2, ['yuki', 'amaka']],
  ] as const)('resends %s to its own guests, and counts them there', (of, n, count, keys) => {
    const other = of === FIRST ? FOLLOW_UP : FIRST;
    const ticks = { email: true, sms: true, wa: false };
    const asked = run(
      two(),
      openOn(of),
      { type: 'open', open: { kind: 'draft' } },
      { type: 'resending', open: true, of },
    );
    expect(resendOf(asked, of, ticks)).toMatchObject({ n, count });

    const sent = run(asked, { type: 'resent', ticks });
    expect(sent.resending).toBe(false);
    expect(everyone(sent, of).groups[0]).toMatchObject({ key: 'inProgress', count });
    expect(resendOf(sent, of, ticks).n).toBe(n - count);
    expect(everyone(sent, other)).toEqual(everyone(two(), other));

    const landed = land(sent);
    const reached = reachViewOf(two(), of).parts[0]?.count ?? 0;
    expect(title(landed, of)).toBe(`Reached ${reached + count} of 96`);
    for (const key of keys) expect(person(landed, of, key)?.fixes).toEqual([]);
    expect(title(landed, other)).toBe(title(two(), other));
  });

  it('carries a sent message’s marks with it when a follow-up is written, sent and set aside', () => {
    const sent = run(
      two(),
      openOn(FOLLOW_UP),
      { type: 'markTold', key: 'joaquin' },
      { type: 'back' },
    );
    const writing = run(sent, { type: 'followUp', base: null });

    expect([title(writing, FIRST), title(writing, 'draft+1')]).toEqual([
      'Reached 93 of 96',
      'Reached 92 of 96',
    ]);

    const away = run(
      writing,
      { type: 'body', text: 'The bar opens at six.' },
      { type: 'newMessage' },
      { type: 'openThread', id: 'new-1' },
    );
    expect(title(away, 'draft+1')).toBe('Reached 92 of 96');
    expect(person(away, FIRST, 'joaquin')).toBeUndefined();
  });

  it('gives the third message its own results, not the second’s marks', () => {
    const typed = run(
      two(),
      openOn(FOLLOW_UP),
      { type: 'markTold', key: 'tomas' },
      { type: 'back' },
      { type: 'followUp', base: null },
      { type: 'body', text: 'The bar opens at six.' },
      { type: 'send' },
      { type: 'confirm' },
    );
    const gone = tick(typed, ANSWER_SECONDS + COUNTDOWN_SECONDS + SENDING_SECONDS + 1);

    expect(gone.draft?.step).toBe('sent');
    expect(reachViewOf(gone, FOLLOW_UP)).toMatchObject({
      title: 'Reached 92 of 96',
      line: '4 can’t be told',
    });
    expect(missed(gone, FOLLOW_UP)).toEqual(['Tomás Ferreira', 'Joaquín Ruiz']);
    expect(missed(gone, 'draft+1')).toEqual([
      'Yuki Tanaka',
      'Amaka Eze',
      'Sophie Laurent',
      'Joaquín Ruiz',
    ]);
  });

  it('says on the row what the latest message has reached, open or set aside', () => {
    const marked = run(two(), openOn(FOLLOW_UP), { type: 'markTold', key: 'sophie' });
    const aside = run(marked, { type: 'newMessage', leaveOnItsWay: true });
    const line = (m: Messages) => {
      const own = ownThreads(m).find((one) => one.id === 'new-1');

      return own == null ? '' : ownRowLineOf(m, own, 'en-US');
    };

    expect(line(two())).toBe('To Coming · Reached 91 of 96');
    expect(line(marked)).toBe('To Coming · Reached 92 of 96');
    expect(line(aside)).toBe('To Coming · Reached 92 of 96');
  });

  it('keeps the conversation’s row lit from either Who it reached', () => {
    const lit = (m: Messages) =>
      Object.values(sectionsOf(m))
        .flat()
        .filter((id) => sameOpen(m, id));

    for (const of of BOTH)
      expect(lit(run(two(), openOn(of)))).toEqual([{ kind: 'draft', id: 'new-1' }]);
  });
});

describe('the first receipt beside a follow-up’s Cancel (sc-205047, sc-185392)', () => {
  it('stays open and whole while the Cancel is unconfirmed, then cancelled or gone', () => {
    const after = ANSWER_SECONDS + UNCONFIRMED_SECONDS + 1;
    const cancelled = tick(startOf('unconfirmedCancelled', false), after);
    const went = tick(startOf('unconfirmedWent', false), after);

    for (const m of [startOf('unconfirmedEs', false), cancelled, went])
      expect(title(m, FIRST)).toBe('Reached 94 of 96');
    expect(cancelled.draft).toMatchObject({ step: 'write', cancelled: true });
    expect(cancelled.draft?.body).not.toBe('');
    expect(went.draft?.step).toBe('sent');
    expect(title(went, FOLLOW_UP)).toBe('Reached 91 of 96');
  });
});

describe('a message with no follow-up (sc-205047)', () => {
  it('opens its whole receipt once sent, and still counts so far while sending', () => {
    const sent = startOf('sent', false);

    expect(title(sent, FOLLOW_UP)).toBe('Reached 94 of 96');
    expect(missed(sent, FOLLOW_UP)).toEqual(['Tomás Ferreira', 'Joaquín Ruiz']);
    expect(title(startOf('sentReached', false), FOLLOW_UP)).toBe('Reached 38 of 96 so far');
  });

  it('goes back to Parking from its follow-up’s Who it reached', () => {
    const parking = run(startOf('manyNeedsYou', false), { type: 'followUp', base: 'parking' });
    const gone = tick(
      run(
        parking,
        { type: 'body', text: 'Use the north gate.' },
        { type: 'send' },
        { type: 'confirm' },
      ),
      ANSWER_SECONDS + COUNTDOWN_SECONDS + SENDING_SECONDS + 1,
    );
    const back = run(gone, openOn(FOLLOW_UP), { type: 'back' });

    expect(gone.draft?.step).toBe('sent');
    expect(back.open).toEqual({ kind: 'many', key: 'parking' });
    expect(reduce(back, { type: 'back' }).open).toBeNull();
    expect(title(back, 'parking')).toBe('Reached 131 of 142');
  });
});
