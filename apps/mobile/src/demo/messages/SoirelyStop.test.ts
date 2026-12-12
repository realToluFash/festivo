import { init } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { briefingStart, pressBriefingSend } from '../briefing/briefingModel.ts';
import { reachOf, reduceMakeLive, makeLiveStart } from '../events/MakeLive.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { pressTextAll, pressTextLink, stoppedSeed, textSeed } from '../staffLink/StaffTextModel.ts';
import { type Action, type Messages, reduce, startOf } from './MessagesModel.ts';
import { reachViewOf } from './Reach.ts';
import {
  STOP_SEEN,
  STOP_UNSEEN,
  caughtWholeLines,
  noticeOf,
  onConfirmPress,
  onSendPress,
  refusalOf,
  refusedNow,
  stopTime,
  stopWhen,
} from './SoirelyStop.ts';

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

const LEAD =
  'Not sent. Soirely stopped messages from Ire Events, so nothing was queued and no credits were used.';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);

describe('a press while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  it('refuses Send at once only when the page knows', () => {
    expect(onSendPress(null)).toBe('carryOn');
    expect(onSendPress(undefined)).toBe('carryOn');
    expect(onSendPress(STOP_UNSEEN)).toBe('carryOn');
    expect(onSendPress(STOP_SEEN)).toBe('refuse');
  });

  it('has the server refuse the check’s own Send whether or not the page knew', () => {
    expect(onConfirmPress(null)).toBe('carryOn');
    expect(onConfirmPress(STOP_UNSEEN)).toBe('refuse');
    expect(onConfirmPress(STOP_SEEN)).toBe('refuse');
  });

  it('counts each refusal, and the page knows from the first', () => {
    expect(refusedNow(STOP_UNSEEN)).toEqual({ seen: true, refused: 1 });
    expect(refusedNow(refusedNow(STOP_SEEN))).toEqual({ seen: true, refused: 2 });
  });

  it('shows the notice only once the page knows', () => {
    expect(noticeOf(null)).toBeNull();
    expect(noticeOf(STOP_UNSEEN)).toBeNull();
    expect(noticeOf(STOP_SEEN)).toEqual({
      title: 'Messages are stopped',
      body: 'Soirely stopped messages from Ire Events to guests, staff and clients on Monday, Nov 2 at 20:40. Nothing goes by email, text or WhatsApp until Soirely lets them go again. Soirely support tells your owners why.',
    });
  });

  it('writes the stop with its day, and a cancelled line’s time with its day too', () => {
    expect(stopWhen()).toBe('Monday, Nov 2 at 20:40');
    expect(stopTime()).toBe('20:40 on Mon, Nov 2');
  });

  it('ends each surface’s refusal with what still holds there', () => {
    expect(refusalOf('composer').words).toBe(`${LEAD} Your message is still here.`);
    expect(refusalOf('invitations').words).toBe(`${LEAD} Your guests stay not yet invited.`);
    expect(refusalOf('invitations', 'Ire Events', { copyLink: false, ownWhatsApp: true })).toEqual({
      lead: LEAD,
      tail: 'Your guests stay not yet invited. You can still invite from your own WhatsApp.',
      words: `${LEAD} Your guests stay not yet invited. You can still invite from your own WhatsApp.`,
    });
    expect(refusalOf('staffLink').words).toBe(`${LEAD} Copy link still works.`);
    expect(refusalOf('briefing').words).toBe(`${LEAD} Copy link still works.`);
    expect(refusalOf('briefing', 'Ire Events', { copyLink: false, ownWhatsApp: false })).toEqual({
      lead: LEAD,
      tail: null,
      words: LEAD,
    });
  });

  it('gives the credits line only to a caught message that had texts or WhatsApp messages', () => {
    const line =
      'Cancelled by Soirely at 20:40 on Mon, Nov 2, when messages from Ire Events were stopped. It will not go later.';
    expect(caughtWholeLines({ sms: false, wa: false })).toEqual({ line, more: null });
    expect(caughtWholeLines({ sms: true, wa: false }).more).toBe(
      'The credits set aside for it are back in your balance.',
    );
    expect(caughtWholeLines({ sms: false, wa: true }).more).not.toBeNull();
  });
});

describe('Messages while stopped', () => {
  it('keeps the message on write at Send, with no check, and says so again on a second press', () => {
    const m = startOf('messagesStopped', false);
    const once = run(m, { type: 'send' });
    expect(once.draft?.step).toBe('write');
    expect(once.draft?.body).toBe(m.draft?.body);
    expect(once.soirelyStop).toEqual({ seen: true, refused: 1 });
    expect(once.stopRefusedIn).toBe('composer');
    expect(run(once, { type: 'send' }).soirelyStop?.refused).toBe(2);
  });

  it('opens the check in the race, and the check’s Send is refused and the stop known', () => {
    const m = startOf('messagesStoppedAtSend', false);
    const checking = run(m, { type: 'send' });
    expect(checking.draft?.step).toBe('check');
    const refused = run(checking, { type: 'confirm' });
    expect(refused.draft?.step).toBe('write');
    expect(refused.draft?.going).toBeUndefined();
    expect(refused.soirelyStop).toEqual({ seen: true, refused: 1 });
    expect(noticeOf(refused.soirelyStop)).not.toBeNull();
  });

  it('refuses Later… from the race’s check, so nothing is scheduled', () => {
    const checking = run(startOf('messagesStoppedAtSend', false), { type: 'send' });
    const refused = run(checking, {
      type: 'schedule',
      at: { date: '2026-11-05', time: '09:00' },
    });
    expect(refused.draft?.step).toBe('write');
    expect(refused.when).toBe(false);
    expect(refused.soirelyStop).toEqual({ seen: true, refused: 1 });
  });

  it('refuses an answer to a guest: not told, no credits spent, the refusal in that conversation', () => {
    const m = startOf('messagesStopped', false);
    const refused = run(m, { type: 'answer', key: 'lucia', text: 'Yes, there is parking.' });
    expect(refused.answers.lucia).toBeUndefined();
    expect(refused.balance).toBe(m.balance);
    expect(refused.soirelyStop?.refused).toBe(1);
    expect(refused.stopRefusedIn).toBe('lucia');
  });

  it('has the scheduled message caught whole and the stop’s texts not reached: 129 of 142', () => {
    const stopped = startOf('messagesStopped', false);
    expect(stopped.kept.some((one) => one.draft.caught === true)).toBe(true);
    const view = reachViewOf(startOf('messagesStoppedCaught', false), 'parking');
    expect(view.title).toBe('Reached 129 of 142');
    expect(view.head).toBe('Not reached · 13');
    expect(view.groups.find((group) => group.key === 'stopped')?.count).toBe(2);
  });
});

describe('Who it reached while stopped (sc-156159)', () => {
  const caught = () => startOf('messagesStoppedCaught', false);

  it('refuses Resend at once, so no check opens, and the refusal is at Resend', () => {
    const m = caught();
    const refused = run(m, { type: 'resending', open: true });
    expect(refused.resending).toBe(false);
    expect(refused.open).toEqual(m.open);
    expect(refused.stopRefusedIn).toBe('resend');
    expect(refused.soirelyStop?.refused).toBe(1);
  });

  it('refuses the resend check’s Send in the race, and goes back to Who it reached', () => {
    const m = { ...caught(), soirelyStop: STOP_UNSEEN, resending: true };
    const refused = run(m, { type: 'resent' });
    expect(refused.resending).toBe(false);
    expect(refused.open).toEqual({ kind: 'reached', of: 'parking' });
    expect(refused.stopRefusedIn).toBe('resend');
    expect(noticeOf(refused.soirelyStop)).not.toBeNull();
  });

  it('refuses Send again: not marked sent, and the refusal on that person', () => {
    const m = caught();
    const refused = run(m, { type: 'sendAgain', key: 'tomas' });
    expect(refused.again).toEqual(m.again);
    expect(refused.waiting).toEqual(m.waiting);
    expect(refused.stopRefusedIn).toBe('person.tomas');
  });

  it('refuses Send by SMS: nothing texted, no credits spent, the card still open', () => {
    const m = { ...caught(), trying: 'parking.chidi' };
    const refused = run(m, { type: 'sendBySms', key: 'chidi' });
    expect(refused.texted).toEqual(m.texted);
    expect(refused.balance).toBe(m.balance);
    expect(refused.trying).toBe('parking.chidi');
    expect(refused.stopRefusedIn).toBe('person.chidi');
  });

  it('ends each refusal there with nothing more to keep', () => {
    expect(refusalOf('reached').words).toBe(LEAD);
  });
});

describe('what still works while stopped (sc-156159)', () => {
  it('marks an answer done and back to waiting, since neither sends', () => {
    const m = startOf('messagesStopped', false);
    const done = run(m, { type: 'markDone', key: 'lucia' });
    expect(done.done).toContain('lucia');
    expect(done.stopRefusedIn).toBeUndefined();
    expect(run(done, { type: 'markWaiting', key: 'lucia' }).done).not.toContain('lucia');
  });
});

describe('a scheduled message’s Send now in the race (sc-156159)', () => {
  it('is refused, and the message shows as caught rather than back on write', () => {
    const m = startOf('messagesStoppedAtSend', false);
    const id = m.kept.find((one) => one.draft.at != null)?.id;
    expect(id).toBeDefined();
    const refused = run(
      m,
      { type: 'openThread', id: id ?? '' },
      { type: 'sendNow' },
      { type: 'confirm' },
    );
    expect(refused.draft?.step).toBe('cancelled');
    expect(refused.draft?.caught).toBe(true);
    expect(refused.soirelyStop).toEqual({ seen: true, refused: 1 });
  });
});

describe('the other Sends while stopped', () => {
  it('refuses Make live’s Send them, and nothing starts sending', () => {
    const event = sampleEvent('evt-draft-4');
    if (event == null) throw new Error('evt-draft-4 is in the sample');
    const s = reduceMakeLive(
      makeLiveStart('makeLiveOfferMessagesStopped'),
      { type: 'send' },
      reachOf('makeLiveOfferMessagesStopped', event),
    );
    expect(s.turn).toMatchObject({ at: 'offer', sending: false });
    expect(s.soirelyStop).toEqual({ seen: true, refused: 1 });
  });

  it('refuses a person’s Text the link, and no check opens', () => {
    const s = pressTextLink(stoppedSeed());
    expect(s.soirelyStop).toEqual({ seen: true, refused: 1 });
    expect(s.texting?.checking ?? false).toBe(false);
    expect(pressTextLink(textSeed('smsOn')).soirelyStop).toBeUndefined();
  });

  it('refuses Text links to on the roster', () => {
    expect(pressTextAll(STOP_SEEN)).toEqual({
      checking: false,
      soirelyStop: { seen: true, refused: 1 },
    });
    expect(pressTextAll(null)).toEqual({ checking: true, soirelyStop: null });
  });

  it('refuses each briefing Send, and Send to changed and Send again with it', () => {
    const stop = briefingStart('messagesStopped').soirelyStop;
    for (const target of ['all', 'changed', 'chinedu'])
      expect(pressBriefingSend(stop, target)).toEqual({
        check: null,
        soirelyStop: { seen: true, refused: 1 },
        refusedAt: target,
      });
    expect(pressBriefingSend(null, 'all')).toEqual({
      check: 'all',
      soirelyStop: null,
      refusedAt: null,
    });
  });
});

describe('the refusal stays where Send was pressed (sc-156159)', () => {
  it('goes once another conversation or draft opens, and the notice stays', () => {
    const refused = run(startOf('messagesStopped', false), { type: 'send' });
    expect(refused.stopRefusedIn).toBe('composer');
    const moves: Action[] = [
      { type: 'open', open: { kind: 'many', key: 'parking' } },
      { type: 'back' },
      { type: 'newMessage' },
      { type: 'followUp', base: 'parking' },
      { type: 'remind', name: 'Lucía Ortega' },
    ];
    for (const move of moves) {
      const after = run(refused, move);
      expect(after.stopRefusedIn, move.type).toBeUndefined();
      expect(noticeOf(after.soirelyStop), move.type).not.toBeNull();
    }
  });

  it('is not on Lucía’s answer box when she is opened again', () => {
    const m = startOf('messagesStopped', false);
    const again = run(
      m,
      { type: 'open', open: { kind: 'guest', key: 'lucia' } },
      { type: 'answer', key: 'lucia', text: 'Yes, there is parking.' },
      { type: 'back' },
      { type: 'open', open: { kind: 'guest', key: 'lucia' } },
    );
    expect(again.stopRefusedIn).toBeUndefined();
    expect(again.soirelyStop?.refused).toBe(1);
  });

  it('goes when the scheduled message opens from its row', () => {
    const m = run(startOf('messagesStoppedAtSend', false), { type: 'send' }, { type: 'confirm' });
    expect(m.stopRefusedIn).toBe('composer');
    const id = m.kept.find((one) => one.draft.at != null)?.id ?? '';
    expect(run(m, { type: 'openThread', id }).stopRefusedIn).toBeUndefined();
  });
});

describe('a refusal tells the page, and the waiting message shows as caught (sc-156159)', () => {
  it('marks the kept scheduled message caught when the race’s Send is refused', () => {
    const m = startOf('messagesStoppedAtSend', false);
    expect(m.kept.find((one) => one.draft.at != null)?.draft.step).toBe('scheduled');
    const refused = run(m, { type: 'send' }, { type: 'confirm' });
    const kept = refused.kept.find((one) => one.draft.at != null)?.draft;
    expect(kept?.step).toBe('cancelled');
    expect(kept?.caught).toBe(true);
  });

  it('keeps the refusal on a scheduled message’s refused Send now, with the notice', () => {
    const m = startOf('messagesStoppedAtSend', false);
    const id = m.kept.find((one) => one.draft.at != null)?.id ?? '';
    const refused = run(m, { type: 'openThread', id }, { type: 'sendNow' }, { type: 'confirm' });
    expect(refused.draft?.caught).toBe(true);
    expect(refused.stopRefusedIn).toBe('composer');
    expect(noticeOf(refused.soirelyStop)).not.toBeNull();
    expect(run(refused, { type: 'sendNow' }).draft?.step).toBe('cancelled');
  });
});

describe('a scheduled message left part way is still waiting, so a refusal catches it (sc-156159)', () => {
  const lucia = [
    { type: 'open', open: { kind: 'guest', key: 'lucia' } },
    { type: 'answer', key: 'lucia', text: 'Yes, there is parking.' },
  ] as const satisfies readonly Action[];

  it('catches one left open in Edit, so Save does not schedule it again', () => {
    const m = startOf('messagesStoppedAtSend', false);
    const id = m.kept.find((one) => one.draft.at != null)?.id ?? '';
    const refused = run(m, { type: 'openThread', id }, { type: 'editScheduled' }, ...lucia);
    expect(refused.stopRefusedIn).toBe('lucia');
    const saved = run(refused, { type: 'openThread', id }, { type: 'saveScheduled' });
    expect(saved.draft?.step).toBe('cancelled');
    expect(saved.draft?.caught).toBe(true);
  });

  it('catches one left in Send now’s check, so keeping it does not schedule it again', () => {
    const m = startOf('messagesStoppedAtSend', false);
    const id = m.kept.find((one) => one.draft.at != null)?.id ?? '';
    const refused = run(m, { type: 'openThread', id }, { type: 'sendNow' }, ...lucia);
    expect(refused.stopRefusedIn).toBe('lucia');
    const kept = run(refused, { type: 'openThread', id }, { type: 'keepScheduled' });
    expect(kept.draft?.step).toBe('cancelled');
    expect(kept.draft?.caught).toBe(true);
  });
});

describe('Tell guests while stopped (sc-156159, pm #157864)', () => {
  const telling = (): Messages => ({ ...startOf('messagesStopped', false), telling: true });

  it('refuses Send: the sheet stays open, nothing is told, and the refusal is in the sheet', () => {
    const m = telling();
    const refused = run(m, { type: 'tellSent' });
    expect(refused.telling).toBe(true);
    expect(refused.untold).toBe(m.untold);
    expect(refused.changeRow).toBe(m.changeRow);
    expect(refused.stopRefusedIn).toBe('tell');
    expect(refused.soirelyStop?.refused).toBe(1);
    expect(run(refused, { type: 'tellSent' }).soirelyStop?.refused).toBe(2);
  });

  it('refuses the all-told Send the same way', () => {
    const refused = run(telling(), { type: 'tellAllTold' });
    expect(refused.telling).toBe(true);
    expect(refused.stopRefusedIn).toBe('tell');
  });

  it('takes the refusal away with Not now, so the next sheet opens without it', () => {
    const closed = run(telling(), { type: 'tellSent' }, { type: 'notNow' });
    expect(closed.telling).toBe(false);
    expect(closed.stopRefusedIn).toBeUndefined();
    expect(noticeOf(closed.soirelyStop)).not.toBeNull();
  });

  it('tells as before when nothing is stopped', () => {
    const sent = run({ ...startOf('write', false), telling: true }, { type: 'tellSent' });
    expect(sent.telling).toBe(false);
    expect(sent.stopRefusedIn).toBeUndefined();
  });
});
