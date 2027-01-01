import { describe, expect, it } from 'vitest';

import {
  answersClosed,
  awayOf,
  changeDraft,
  codeLetsIn,
  codeName,
  contactProblem,
  DRAFT_MESSAGE,
  draftReady,
  draftUnchanged,
  eventLine,
  FIRST_CODE,
  type GuestState,
  hasCode,
  heldBy,
  hiddenContact,
  namesNow,
  NEW_ADDRESS,
  NOTHING_SAVED,
  ON_THE_DAY,
  openProfile,
  partyLeft,
  partyNow,
  peopleOf,
  reconnect,
  recoveryMatches,
  removeContact,
  savedCode,
  savedCodes,
  saveIreti,
  sendAnswer,
  sendMessage,
  START,
  startAnswer,
  toggleEvent,
  upcoming,
  verifiedCount,
  verifyContact,
  WAITING_NUMBER,
  write,
} from './model.ts';

const answerForOne = (state: GuestState): GuestState =>
  sendAnswer(changeDraft(startAnswer(state, 'ireti'), { guest: false }));

describe('an answer', () => {
  it('keeps who is coming while the first question is answered again', () => {
    const off = changeDraft(startAnswer(START, 'ireti'), { guest: false });
    const again = changeDraft(off, { reply: 'coming' });

    expect(again.draft).toMatchObject({ guest: false, reply: 'coming' });
  });

  it('brings the kitchen note back with the person it is about', () => {
    const off = changeDraft(startAnswer(START, 'ireti'), { guest: false });

    expect(changeDraft(off, { guest: true }).draft?.note).toBe('No nuts (allergy)');
  });

  it('for one is one person on the invitation, the code and the next change', () => {
    const state = answerForOne(START);

    expect(partyNow(state, 'ireti')).toBe('Folake Adeyemi. Dapo can’t come.');
    expect(namesNow(state, 'ireti')).toBe('Folake Adeyemi');
    expect(namesNow(START, 'ireti')).toBe('Folake & Dapo Adeyemi');
    expect(peopleOf('ireti', state.answers.ireti.guest)).toBe('You · 1 person');
    expect(codeName(state, 'ireti')).toBe('Folake Adeyemi');
    expect(codeLetsIn(state, 'ireti')).toBe('It lets in one person: you.');
    expect(state.answers.ireti.on).toBe('today');
    expect(startAnswer(state, 'ireti').draft?.guest).toBe(false);
  });

  it('for Bisi leaves the other invitation to that wedding alone', () => {
    const state = sendAnswer(changeDraft(startAnswer(START, 'bisi'), { reply: 'coming' }));

    expect(state.answers.bisi.reply).toBe('coming');
    expect(state.answers.wedding).toEqual(START.answers.wedding);
  });

  it('that was not sent keeps everything chosen, and then sends', () => {
    const failed = sendAnswer({
      ...changeDraft(startAnswer(START, 'ireti'), { guest: false }),
      failNext: 'answer',
    });

    expect(failed.draft).toMatchObject({ failed: true, guest: false });
    expect(failed.answers.ireti.guest).toBe(true);
    expect(sendAnswer(failed).answers.ireti.guest).toBe(false);
  });

  it('has nothing to send while it is still Not sure yet', () => {
    const draft = startAnswer(START, 'dinner');

    expect(draftReady(draft)).toBe(false);
    expect(draftReady(changeDraft(draft, { reply: 'coming' }))).toBe(true);
    expect(draftReady(changeDraft(draft, { reply: 'no' }))).toBe(true);
    expect(draftReady(startAnswer(START, 'bisi'))).toBe(false);
  });

  it('is one the host already has when Sorry is kept, and not once it changes', () => {
    const said = sendAnswer(changeDraft(startAnswer(START, 'ireti'), { reply: 'no' }));
    const again = startAnswer(said, 'ireti');

    expect(draftReady(again)).toBe(false);
    expect(draftUnchanged(again)).toBe(true);
    expect(draftUnchanged(changeDraft(again, { reply: 'maybe' }))).toBe(false);
    expect(draftUnchanged(said)).toBe(false);
  });

  it('closes on each event’s own date', () => {
    const closed = { ...START, moment: 'closed' as const };

    expect(answersClosed(START, 'ireti')).toBe(false);
    expect(answersClosed(closed, 'ireti')).toBe(true);
    expect(answersClosed(closed, 'bisi')).toBe(false);
    expect(answersClosed(ON_THE_DAY, 'bisi')).toBe(true);
    expect(answersClosed(ON_THE_DAY, 'dinner')).toBe(false);
  });
});

describe('a door code', () => {
  it('is there only when the answer is Coming and the event is not paused', () => {
    expect(hasCode(START, 'ireti')).toBe(true);
    expect(hasCode({ ...START, paused: true }, 'ireti')).toBe(false);
    expect(hasCode(START, 'bisi')).toBe(false);
    expect(hasCode(START, 'dinner')).toBe(false);
  });

  it('is kept for a day without a connection', () => {
    expect(savedCodes(ON_THE_DAY)).toEqual(['ireti', 'dinner']);
    expect(savedCode(ON_THE_DAY, 'wedding')).toBe('expired');
  });

  it('goes with its invitation once the phone hears it was withdrawn', () => {
    const state = reconnect({ ...ON_THE_DAY, link: 'cold', withdrawing: 'ireti' });

    expect(upcoming(state)).toEqual(['wedding', 'bisi', 'dinner']);
    expect(savedCodes({ ...state, link: 'cold' })).toEqual(['dinner']);
    expect(awayOf(state, 'wedding')).toBe('In 6 days');
    expect(state.answers.dinner.reply).toBe('coming');
  });
});

describe('notifications', () => {
  it('keep each event’s choice while the phone is off', () => {
    const back = { ...{ ...START, alerts: 'off' as const }, alerts: 'on' as const };

    expect(back.muted).toEqual(['dinner']);
  });

  it('share one choice between two invitations to an event', () => {
    expect(toggleEvent(START, 'wedding').muted).toEqual(['dinner', 'wedding']);
    expect(toggleEvent(START, 'dinner').muted).toEqual([]);
  });
});

describe('emails and phone numbers', () => {
  it('are added and finished in either order', () => {
    const one = verifyContact(verifyContact(START, NEW_ADDRESS), WAITING_NUMBER);
    const other = verifyContact(verifyContact(START, WAITING_NUMBER), NEW_ADDRESS);

    expect(verifiedCount(START)).toBe(4);
    expect(verifiedCount(one)).toBe(6);
    expect(verifiedCount(other)).toBe(6);
    expect(one.saved).toEqual(START.saved);
  });

  it('are not added twice', () => {
    expect(verifyContact(START, 'Folake@example.com').contacts).toHaveLength(5);
  });

  it('take only their own invitations with them', () => {
    expect(upcoming(removeContact(START, 'work'))).toEqual(['ireti', 'wedding', 'bisi']);
    expect(upcoming(removeContact(START, 'ng'))).toEqual(upcoming(START));
    expect(upcoming(removeContact(START, 'home'))).toEqual(['bisi', 'dinner']);
  });

  it('say which of two invitations to an event stayed', () => {
    expect(eventLine(START, 'wedding')).toBe('Adaeze & Tunde’s wedding, 2 invitations');
    expect(eventLine(removeContact(START, 'home'), 'wedding')).toBe(
      'Adaeze & Tunde’s wedding, Bisi Adeyemi',
    );
    expect(eventLine(removeContact(START, 'uk'), 'wedding')).toBe(
      'Adaeze & Tunde’s wedding, Folake & Dapo Adeyemi',
    );
    expect(eventLine(START, 'dinner')).toBe('The Harcourt Foundation dinner');
    expect(partyLeft(START, 'wedding')).toBeNull();
    expect(partyLeft(removeContact(START, 'home'), 'wedding')).toBe('Bisi Adeyemi');
    expect(partyLeft(removeContact(START, 'uk'), 'wedding')).toBe('Folake & Dapo Adeyemi');
    expect(partyLeft(START, 'dinner')).toBeNull();
  });

  it('name only invitations still on the list', () => {
    const home = START.contacts[0];
    if (home == null) throw new Error('No contact');

    expect(heldBy({ ...START, saved: ['wedding'] }, home)).toEqual(['wedding']);
  });

  it('are checked before a code is sent', () => {
    expect(contactProblem('')).not.toBeNull();
    expect(contactProblem('bisi.family@example')).not.toBeNull();
    expect(contactProblem('07700 900 175')).not.toBeNull();
    expect(contactProblem(NEW_ADDRESS)).toBeNull();
    expect(contactProblem(WAITING_NUMBER)).toBeNull();
  });

  it('are hidden where a code was sent', () => {
    expect(hiddenContact('folake@example.com')).toBe('f•••••@example.com');
    for (const typed of ['+44 7700 900 142', '+447700900142', '+4477 0090 0142']) {
      expect(hiddenContact(typed)).toBe('+44 •••• ••• 142');
    }
    expect(hiddenContact('+2347005550142')).toBe('+234 •••• ••• 142');
  });
});

describe('a message', () => {
  const written = write(START, 'ireti', DRAFT_MESSAGE);
  const failed = sendMessage({ ...written, failNext: 'message' }, 'ireti');

  it('that was not sent keeps its words, and is there once when sent', () => {
    expect(failed.notSent).toBe('ireti');
    expect(failed.writing.ireti).toBe(DRAFT_MESSAGE);
    const sent = sendMessage(failed, 'ireti');

    expect(sent.messages.ireti.filter(({ text }) => text === DRAFT_MESSAGE)).toHaveLength(1);
    expect(sent.writing.ireti).toBe('');
  });

  it('keeps its notice until the words change', () => {
    expect(write(failed, 'ireti', DRAFT_MESSAGE).notSent).toBe('ireti');
    expect(write(failed, 'ireti', `${DRAFT_MESSAGE} Thank you!`).notSent).toBeNull();
  });

  it('with no words is not sent', () => {
    expect(sendMessage(write(START, 'ireti', '  '), 'ireti').messages.ireti).toEqual(
      START.messages.ireti,
    );
  });
});

describe('a new profile', () => {
  it('saves the invitation with the answer already sent on the web', () => {
    const state = saveIreti({ ...answerForOne(START), saved: [], contacts: [] });

    expect(upcoming(state)).toEqual(['ireti']);
    expect(state.answers.ireti).toMatchObject({ guest: false, on: 'today' });
    expect(verifiedCount(state)).toBe(1);
    expect(verifiedCount(NOTHING_SAVED)).toBe(0);
  });

  it('is not what opening an existing one gives: the others are there, and the waiting one is not saved', () => {
    const opened = openProfile({ ...NOTHING_SAVED, waiting: true });

    expect(upcoming(opened)).toEqual(['wedding', 'bisi', 'dinner']);
    expect(opened.waiting).toBe(true);
    expect(saveIreti(opened)).toMatchObject({ waiting: false, saved: START.saved });
    expect(openProfile(START)).toBe(START);
  });

  it('takes its recovery code however it is typed', () => {
    expect(recoveryMatches(START, FIRST_CODE.toLowerCase().replaceAll(' ', '-'))).toBe(true);
    expect(recoveryMatches(START, '7KQM 2XRD P9TF W4HM')).toBe(false);
  });
});
