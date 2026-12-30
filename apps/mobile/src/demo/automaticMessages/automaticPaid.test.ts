import { describe, expect, it } from 'vitest';

import {
  type Live,
  answer,
  beforeSent,
  canPress,
  cardOf,
  estimateOf,
  figureOf,
  notesEstimates,
  paidOf,
  press,
  questionOf,
  reachOf,
  settle,
  shownOn,
  startLive,
  summaryOf,
  unsavedOf,
  warningsOf,
} from './automaticPaid.ts';
import {
  type Paid,
  type Setup,
  aheadOf,
  channelsTo,
  offQuestion,
  waitingOf,
} from './automaticRules.ts';
import { BASE, GUESTS } from './automaticSample.ts';
import { STARTS, type StateKey } from './automaticStates.ts';

const setup = (state: StateKey): Setup => STARTS[state]().setup;
const PAID: readonly Paid[] = ['remindersSms', 'remindersWhatsApp', 'beforeTexts'];
const figures = (of: Setup) => PAID.map((paid) => figureOf(estimateOf(of, paid)));
const switched = (of: Setup, switches: Partial<Setup['switches']>): Setup => ({
  ...of,
  switches: { ...of.switches, ...switches },
});

describe('the estimates', () => {
  it('are 21, 14 and 58 over every send still to go (boards 07 and 10)', () => {
    expect(figures(BASE)).toEqual([21, 14, 58]);
    expect(figures(switched(BASE, { remindersSms: false, beforeTexts: false }))).toEqual([
      21, 14, 58,
    ]);
  });

  it('count a guest once where WhatsApp takes the place of their text', () => {
    expect(figures(switched(BASE, { remindersWhatsApp: true }))).toEqual([19, 14, 58]);
  });

  it('count a coming guest whom only a text reaches, while the texts are still off', () => {
    const texted = GUESTS.find(
      ({ standing, email, mobile }) => standing === 'coming' && email != null && mobile,
    );
    if (texted == null) throw new Error('nobody coming has both an email and a mobile');
    const guests = GUESTS.map((guest) => (guest === texted ? { ...guest, email: null } : guest));
    const on = { ...BASE, guests };

    expect(figureOf(estimateOf(on, 'beforeTexts'))).toBe(58);
    expect(figureOf(estimateOf(switched(on, { beforeTexts: false }), 'beforeTexts'))).toBe(58);
  });

  it('count only what is left once the first has gone (board 30)', () => {
    expect(figures(setup('whatsapp-follow-up'))).toEqual([11, 8, 58]);
  });

  it('show no figure for a calculated zero, and still let it be turned on (board 37)', () => {
    const of = setup('channels-zero');

    expect(estimateOf(of, 'remindersWhatsApp')).toEqual({ state: 'calculated', credits: 0 });
    expect(figures(of)).toEqual([21, null, 58]);
    expect(canPress(of, 'remindersWhatsApp')).toBe(true);
  });

  it.each(PAID)('hold %s off while loading or unavailable, and never on', (paid) => {
    for (const read of ['loading', 'unavailable'] as const) {
      const of = { ...BASE, estimates: { ...BASE.estimates, [paid]: read } };

      expect(estimateOf(of, paid)).toEqual({ state: read });
      expect(canPress(switched(of, { [paid]: false }), paid)).toBe(false);
      expect(canPress(switched(of, { [paid]: true }), paid)).toBe(true);
      for (const other of PAID.filter((one) => one !== paid))
        expect(canPress(switched(of, { [other]: false }), other)).toBe(true);
    }
  });

  it('are explained only where Reminders to answer shows one', () => {
    expect(notesEstimates(BASE, 'reminders')).toBe(true);
    expect(notesEstimates(setup('channels-zero'), 'reminders')).toBe(true);
    expect(notesEstimates(BASE, 'before')).toBe(false);
    for (const state of ['channels-loading', 'channels-unavailable'] as const)
      expect(notesEstimates(setup(state), 'reminders')).toBe(false);
  });
});

describe('Channels', () => {
  it('offers what the app does, and is not on a card with none', () => {
    expect(paidOf(BASE, 'reminders')).toEqual(['remindersSms', 'remindersWhatsApp']);
    expect(paidOf(setup('requested-off'), 'reminders')).toEqual(['remindersWhatsApp']);
    const without: readonly StateKey[] = ['turned-off', 'needs-a-date', 'draft', 'off-at-once'];
    for (const state of without) expect(cardOf(setup(state), 'reminders').waiting).toBeNull();
    expect(cardOf(setup('before-sent'), 'reminders').waiting).toBe(0);
  });

  it('sends a reminder the way the invitation went, and by email where nothing else is left', () => {
    const to = (id: string, of: Setup = BASE) => {
      const guest = of.guests.find((one) => one.id === id);

      return guest == null ? null : channelsTo(of, 'reminders', guest);
    };
    const byWhatsApp = switched(BASE, { remindersWhatsApp: true });

    expect(to('abimbola-lawal')).toEqual(['email', 'sms']);
    expect(to('abimbola-lawal', byWhatsApp)).toEqual(['email', 'whatsapp']);
    expect(to('fatima-sesay')).toEqual(['sms']);
    expect(to('fatima-sesay', switched(BASE, { remindersSms: false }))).toEqual([]);
    expect(to('gideon-asante')).toEqual(['email']);
    expect(to('nadia-haddad')).toEqual([]);
    const noTemplate = { ...byWhatsApp, templates: { answers: true, page: false, before: true } };
    expect(to('abimbola-lawal', noTemplate)).toEqual(['email', 'sms']);
  });

  it('gives Before you come one text at most, with or without an email', () => {
    for (const guest of GUESTS) {
      const texts = channelsTo(BASE, 'before', guest).filter((one) => one !== 'email');
      expect(texts).toHaveLength(guest.mobile ? 1 : 0);
      if (guest.mobile) expect(texts).toEqual([guest.whatsApp ? 'whatsapp' : 'sms']);
    }
  });
});

describe('Before you come', () => {
  const counts = (of: Setup) => [
    waitingOf(of, 'before'),
    cardOf(of, 'before').next?.count,
    offQuestion(of, 'before')?.sends[0]?.count,
    aheadOf(of, 'before')[0]?.sends.length,
  ];

  it('counts the guests it can reach, 63 of the 64 who are coming', () => {
    expect(GUESTS.filter(({ standing }) => standing === 'coming')).toHaveLength(64);
    expect(counts(BASE)).toEqual([63, 63, 63, 63]);
    expect(summaryOf(BASE, 'before').line).toEqual({ kind: 'next', day: '2026-11-04', count: 63 });
  });

  it('counts a guest only a text can reach while the text option is on (board 34)', () => {
    const live = startLive(setup('before-text-alone'));
    const off = settle(press(live, 'beforeTexts'), 'beforeTexts');

    expect(counts(live.setup)).toEqual([63, 63, 63, 63]);
    expect(counts(off.setup)).toEqual([62, 62, 62, 62]);
    expect(counts(settle(press(off, 'beforeTexts'), 'beforeTexts').setup)).toEqual([
      63, 63, 63, 63,
    ]);
    expect(figureOf(estimateOf(off.setup, 'beforeTexts'))).toBe(58);
  });
});

describe('the credits warning', () => {
  it('counts one send, within 48 hours of it (boards 18 and 39)', () => {
    expect(warningsOf(BASE)).toEqual([]);
    expect(warningsOf(setup('few-credits')).map(({ day, credits }) => [day, credits])).toEqual([
      ['2026-10-28', 9],
    ]);
    expect(warningsOf({ ...setup('few-credits'), credits: 9 })).toEqual([]);
    expect(warningsOf(switched(setup('few-credits'), { remindersSms: false }))).toEqual([]);
  });

  it('counts the sends before it against the same balance', () => {
    const of = { ...setup('meals'), now: '2026-11-02T11:00:00Z' };

    expect(warningsOf({ ...of, credits: 60 }).map(({ message }) => message)).toEqual(['before']);
    expect(warningsOf({ ...of, credits: 67 })).toEqual([]);
  });
});

describe('the Messages tab', () => {
  const line = (state: StateKey, message: 'reminders' | 'before' = 'reminders') =>
    summaryOf(setup(state), message);

  it('names a requested follow-up in place of the next send only with reminders off', () => {
    expect(line('requested-off')).toEqual({
      state: 'off',
      noReplyBy: false,
      line: { kind: 'requested', day: '2026-11-01', count: 1 },
    });
    expect(line('requested').line).toEqual({ kind: 'next', day: '2026-10-28', count: 26 });
  });

  it('puts no reply-by date over a next send that is still due', () => {
    expect(line('needs-a-date')).toEqual({ state: 'off', noReplyBy: true, line: null });
    expect(line('no-date-meals')).toEqual({
      state: 'on',
      noReplyBy: true,
      line: { kind: 'next', day: '2026-10-26', count: 12 },
    });
    const asked = { ...setup('requested-off'), replyBy: null };
    expect(summaryOf(asked, 'reminders')).toEqual({
      state: 'off',
      noReplyBy: true,
      line: { kind: 'requested', day: '2026-11-01', count: 1 },
    });
  });

  it('says what a draft, a short balance and a send that has gone say', () => {
    expect(line('draft')).toEqual({ state: 'plainOff', noReplyBy: false, line: null });
    expect(line('few-credits').line).toEqual({ kind: 'short', day: '2026-10-28' });
    expect(line('before-sent', 'before').line).toEqual({
      kind: 'sent',
      day: '2026-11-04',
      reached: 65,
      total: 66,
    });
  });
});

describe('who a send reached', () => {
  it('is 65 of 66 for Before you come (boards 19 and 43)', () => {
    expect(beforeSent(setup('before-sent'))).toEqual({ day: '2026-11-04', reached: 65, total: 66 });
    expect(beforeSent(setup('before-sent-to-all'))).toMatchObject({ reached: 66, total: 66 });
  });

  it('leaves out the guest no channel reaches', () => {
    const reach = (state: StateKey) =>
      setup(state).went.map((went) => {
        const { reached, total } = reachOf(setup(state), went);

        return [went.day, reached, total];
      });

    expect(reach('before-sent')[0]).toEqual(['2026-11-03', 12, 12]);
    expect(reach('example-nobody')).toEqual([
      ['2026-10-28', 25, 26],
      ['2026-11-01', 9, 9],
    ]);
  });
});

describe('a switch', () => {
  const off = (live: Live, connected: boolean): Live => ({
    ...live,
    setup: { ...live.setup, connected },
  });

  it('asks before it cancels, and Keep it on changes nothing', () => {
    const live = startLive(BASE);
    const asking = press(live, 'reminders');

    expect(questionOf(asking)?.sends).toHaveLength(3);
    expect(answer(asking, false)).toEqual(live);
    const turning = answer(asking, true);
    expect([shownOn(turning, 'reminders'), turning.setup.switches.reminders]).toEqual([
      false,
      true,
    ]);
    const done = settle(turning, 'reminders');
    expect(done.setup.switches).toEqual({ ...BASE.switches, reminders: false });
    expect([aheadOf(done.setup, 'reminders'), waitingOf(done.setup, 'before')]).toEqual([[], 63]);
  });

  it('turns off at once where nothing would be cancelled', () => {
    const live = press(startLive(setup('before-sent')), 'reminders');

    expect([live.asking, live.saving]).toEqual([null, { reminders: false }]);
  });

  it('shows its last setting after a save that failed, and fails again until the cause has gone', () => {
    const live = startLive({ ...BASE, connected: false });
    const failed = settle(press(live, 'remindersWhatsApp'), 'remindersWhatsApp');

    expect(failed.troubles).toEqual({ remindersWhatsApp: 'notSaved' });
    expect(failed.setup).toBe(live.setup);
    expect(shownOn(failed, 'remindersWhatsApp')).toBe(false);
    const trying = press(failed, 'remindersWhatsApp');
    expect([trying.troubles, trying.saving]).toEqual([
      { remindersWhatsApp: 'notSaved' },
      { remindersWhatsApp: true },
    ]);
    expect(settle(trying, 'remindersWhatsApp').troubles).toEqual({
      remindersWhatsApp: 'notSaved',
    });
    const saved = settle(off(trying, true), 'remindersWhatsApp');
    expect(saved.troubles).toEqual({});
    expect(saved.setup.switches).toEqual({ ...BASE.switches, remindersWhatsApp: true });
  });

  it('keeps a line of its own, which another switch neither clears nor moves', () => {
    const start = startLive({ ...BASE, connected: false });
    const one = settle(press(start, 'remindersSms'), 'remindersSms');
    const both = settle(press(one, 'remindersWhatsApp'), 'remindersWhatsApp');

    expect(both.troubles).toEqual({ remindersSms: 'notSaved', remindersWhatsApp: 'notSaved' });
    const again = settle(press(off(both, true), 'remindersWhatsApp'), 'remindersWhatsApp');
    expect(again.troubles).toEqual({ remindersSms: 'notSaved' });
    expect(again.setup.switches).toEqual({ ...BASE.switches, remindersWhatsApp: true });
  });

  it('has a line for each of the three, and only the one that saves loses its own', () => {
    const lost = settle(
      settle(
        settle(PAID.reduce(press, startLive({ ...BASE, connected: false })), 'remindersSms'),
        'remindersWhatsApp',
      ),
      'beforeTexts',
    );
    const lines = (live: Live) => [unsavedOf(live, 'reminders'), unsavedOf(live, 'before')];
    expect(lines(lost)).toEqual([['remindersSms', 'remindersWhatsApp'], ['beforeTexts']]);
    expect(lost.setup.switches).toEqual(BASE.switches);
    const trying = press(off(lost, true), 'remindersSms');
    expect(lines(trying)).toEqual(lines(lost));

    expect(lines(settle(trying, 'remindersSms'))).toEqual([['remindersWhatsApp'], ['beforeTexts']]);
  });

  it('takes no press while it is tried again, and the next one after', () => {
    const failed: Live = { ...startLive(BASE), troubles: { beforeTexts: 'notSaved' } };
    const trying = press(failed, 'beforeTexts');
    expect(press(trying, 'beforeTexts')).toBe(trying);
    const saved = settle(trying, 'beforeTexts');
    expect([saved.troubles, saved.setup.switches.beforeTexts]).toEqual([{}, false]);

    expect(press(saved, 'beforeTexts').saving).toEqual({ beforeTexts: true });
  });

  it('is lost once where its state says so, and goes through at the next press', () => {
    const live: Live = { ...startLive(BASE), loses: ['beforeTexts'] };
    const lost = settle(press(live, 'beforeTexts'), 'beforeTexts');
    expect([lost.troubles, lost.setup]).toEqual([{ beforeTexts: 'notSaved' }, BASE]);
    const saved = settle(press(lost, 'beforeTexts'), 'beforeTexts');

    expect([saved.troubles, saved.setup.switches.beforeTexts]).toEqual([{}, false]);
  });

  it('says why the API refused, each time it is refused', () => {
    const live = startLive({ ...BASE, refuses: { beforeTexts: 'notAllowed' } });
    const refused = settle(press(live, 'beforeTexts'), 'beforeTexts');

    expect(refused.troubles).toEqual({ beforeTexts: 'notAllowed' });
    expect(settle(press(refused, 'beforeTexts'), 'beforeTexts').troubles).toEqual({
      beforeTexts: 'notAllowed',
    });
    const drafted = press(startLive(BASE), 'beforeTexts');
    expect(settle({ ...drafted, setup: { ...BASE, live: false } }, 'beforeTexts').troubles).toEqual(
      { beforeTexts: 'eventState' },
    );
  });

  it('is not pressed by somebody who may only read, nor twice while it saves', () => {
    const viewer = startLive(setup('view-only'));
    expect(press(viewer, 'before')).toBe(viewer);
    const saving = press(startLive(BASE), 'remindersWhatsApp');
    expect(press(saving, 'remindersWhatsApp')).toBe(saving);
  });
});
