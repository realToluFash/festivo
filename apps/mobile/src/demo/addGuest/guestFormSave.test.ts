import { describe, expect, it } from 'vitest';

import { speechIn } from '../addingGuests/addingGuestsWords.ts';
import type { Reply } from '../addingGuests/addingGuestsRules.ts';
import { countsOf, totalsOf } from '../guestList/guestListRules.ts';
import { ASKED, PEOPLE, SORTED } from '../guestList/guestListSample.ts';
import { longListAt } from '../guestList/longList.ts';
import { detailsIn } from '../guestPage/guestsKept.ts';
import {
  type Visit,
  begunAt,
  eventOf,
  guestsIn,
  opened,
  relisted,
} from '../overviewStages/overviewStagesVisit.ts';
import {
  FILLING,
  type Save,
  type Sent,
  addPressed,
  checkedAgain,
  heard,
  joined,
  leaving,
  newSubmission,
  retried,
} from './guestFormRules.ts';
import { BEFORE, EMEKA, KELECHI } from './guestFormSample.ts';

const { t } = speechIn('en');
const LIST = longListAt('planning', 'manager');
const HERE = LIST.told.event.id;

const start = (): Visit => relisted(begunAt(LIST), HERE, BEFORE);
const ELSEWHERE = eventOf('dayLarge');
const press = (event = HERE, draft = KELECHI): { sent: Sent; save: Save } => {
  const sent = newSubmission(event, draft);

  return { sent, save: addPressed(FILLING, () => sent) };
};
const after = (save: Save, { key }: Sent, ...replies: Reply[]) =>
  replies.reduce((was, reply) => heard(was, key, reply), save);
const guests = (visit: Visit, event = HERE) => guestsIn(visit, event) ?? [];
const called = (visit: Visit, name: string) => guests(visit).filter((one) => one.name === name);

describe('Add pressed offline', () => {
  it('keeps the form, and only another press sends anything', () => {
    const first = press();
    const save = after(first.save, first.sent, 'unsent');
    const again = newSubmission(HERE, KELECHI);

    expect(save).toEqual({ at: 'form', trouble: 'offline' });
    expect(after(save, first.sent, 'saved')).toBe(save);
    expect(again.key).not.toBe(first.sent.key);
    expect(addPressed(save, () => again)).toEqual({ at: 'sending', sent: again });
  });
});

describe('an answer that never came', () => {
  it('is checked before anything is said, and may be confirmed, refused or not known', () => {
    const { sent, save } = press();
    const checking = after(save, sent, 'lost');

    expect(checking).toEqual({ at: 'checking', sent, replays: true });
    expect(after(checking, sent, 'saved')).toEqual({ at: 'saved', sent });
    expect(after(checking, sent, 'refused')).toEqual({ at: 'form', trouble: 'refused' });
    for (const reply of ['lost', 'unsent', 'running'] as const)
      expect(after(checking, sent, reply)).toEqual({ at: 'unknown', sent, replays: true });
  });

  it('is never Not added, whatever a retry comes to short of a refusal', () => {
    const { sent, save } = press();
    const unknown = after(save, sent, 'lost', 'lost');
    const retrying = retried(unknown);

    expect(retrying).toEqual({ at: 'retrying', sent });
    for (const reply of ['lost', 'unsent', 'running'] as const)
      expect(after(retrying, sent, reply)).toEqual(unknown);
    expect(after(retrying, sent, 'spent')).toEqual({ at: 'unknown', sent, replays: false });
  });

  it('offers no retry once the same details cannot be sent again', () => {
    const { sent, save } = press();
    const unknown = after(save, sent, 'lost', 'spent');

    expect(unknown).toEqual({ at: 'unknown', sent, replays: false });
    expect(retried(unknown)).toBe(unknown);
    expect(checkedAgain(unknown)).toEqual({ at: 'checking', sent, replays: false });
    expect(after(checkedAgain(unknown), sent, 'lost')).toEqual(unknown);
  });

  it('sends the same details under the same key, however often it is retried', () => {
    const { sent, save } = press();
    const twice = retried(after(retried(after(save, sent, 'lost', 'lost')), sent, 'running'));

    expect(twice).toEqual({ at: 'retrying', sent });
    expect(twice.at === 'retrying' && twice.sent).toBe(sent);
  });
});

describe('Cancel', () => {
  it('waits while an answer is out, and asks its own question while nobody knows', () => {
    const { sent, save } = press();
    const checking = after(save, sent, 'lost');
    const unknown = after(checking, sent, 'lost');

    expect([save, checking, retried(unknown), unknown].map((one) => leaving(one, KELECHI))).toEqual(
      ['wait', 'wait', 'wait', 'unconfirmed'],
    );
    expect(leaving(FILLING, KELECHI)).toBe('discard');
    expect(leaving({ at: 'form', trouble: 'refused' }, KELECHI)).toBe('discard');
  });
});

describe('a late answer', () => {
  it('is not heard by a form opened since, here or in another event', () => {
    const first = press();
    const elsewhere = press(ELSEWHERE, EMEKA);

    expect(heard(elsewhere.save, first.sent.key, 'saved')).toBe(elsewhere.save);
    expect(heard(FILLING, first.sent.key, 'saved')).toBe(FILLING);
  });

  it('puts the guest in the event Add was pressed in', () => {
    const both = opened(relisted(begunAt(longListAt('day', 'manager')), HERE, BEFORE), ELSEWHERE);
    const visit = joined(t, both, press().sent);

    expect(guests(visit)).toHaveLength(BEFORE.length + 1);
    expect(guests(both, ELSEWHERE).length).toBeGreaterThan(0);
    expect(guests(visit, ELSEWHERE)).toBe(guests(both, ELSEWHERE));
    expect(visit.events[ELSEWHERE]).toBe(both.events[ELSEWHERE]);
  });

  it('is heard by its own save', () => {
    const { sent, save } = press();

    expect(after(save, sent, 'lost', 'lost', 'saved').at).toBe('saved');
  });
});

describe('the list after Add', () => {
  it('goes from 999 guests to 1,000, who are 1,183 people and then 1,186', () => {
    const visit = joined(t, start(), press().sent);

    expect(totalsOf(guests(start()))).toEqual({ guests: 999, people: 1183, notYetInvited: 59 });
    expect(totalsOf(guests(visit))).toEqual({ guests: 1000, people: PEOPLE, notYetInvited: 60 });
  });

  it('moves All and Not yet invited by one, and no other count', () => {
    const before = countsOf(guests(start()));
    const now = countsOf(guests(joined(t, start(), press().sent)));

    expect(now).toEqual({
      ...before,
      all: before.all + 1,
      notYetInvited: before.notYetInvited + 1,
    });
    expect(now).toEqual({ ...countsOf(SORTED), changed: countsOf(SORTED).changed - 1 });
    expect([now.all, now.invited, now.notYetInvited]).toEqual([1000, 940, ASKED.notYetInvited]);
  });

  it('gives the event’s own counts the same figures', () => {
    const told = (visit: Visit) => visit.events[HERE]?.told.guests;

    expect(told(start())).toMatchObject({ list: 999, invited: 940 });
    expect(told(joined(t, start(), press().sent))).toEqual({ ...told(start()), list: 1000 });
  });

  it('adds nobody twice: a check and a retry of one press are one guest', () => {
    const { sent } = press(HERE, { ...KELECHI, fullName: EMEKA.fullName });
    const once = joined(t, start(), sent);

    expect(joined(t, once, sent)).toBe(once);
    const [listed, added] = called(once, EMEKA.fullName);
    expect(called(once, EMEKA.fullName)).toHaveLength(2);
    expect(listed?.companions.map((one) => one.name)).toEqual(['Adanna Nwosu']);
    expect(added?.companions.map((one) => one.name)).toEqual(['Obinna Eze', null]);
  });

  it('adds a second guest for a second press', () => {
    const visit = joined(t, joined(t, start(), press().sent), press().sent);

    expect(called(visit, KELECHI.fullName)).toHaveLength(2);
  });

  it('keeps all that was typed on the guest’s own page', () => {
    const { sent } = press();
    const visit = joined(t, start(), sent);
    const [guest] = called(visit, KELECHI.fullName);
    if (guest == null) throw new Error('nobody was added');

    expect(guest).toMatchObject({
      reply: 'noReply',
      invited: false,
      group: 'Bride’s side',
      allergies: ['Peanuts', 'Tree nuts'],
      companions: [
        { name: 'Obinna Eze', allergies: ['Sesame'] },
        { name: null, allergies: [] },
      ],
    });
    expect(detailsIn(visit, HERE, guest)).toMatchObject({
      greetAs: 'Auntie Kelechi',
      email: 'kelechi.nwosu@example.com',
      mobile: '+447700900456',
      invitation: null,
      needs: { access: ['other'], otherAccess: 'A seat away from the band' },
      companions: [{ needs: { diet: ['vegetarian'] } }, { fullName: null }],
    });
  });
});
