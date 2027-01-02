import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sampleEvent } from './events.ts';
import {
  type Audience,
  BEFORE_OFF_STATES,
  BEFORE_SENT,
  BEFORE_SENT_STATES,
  autoSendOf,
  COMING,
  EMPTY_LINE,
  MESSAGE_STATES,
  SLOW_ANSWER_STATES,
  CANCEL_BESIDE_STATES,
  FOLLOW_REFUSED_STATES,
  MESSAGES_PAGES,
  MW,
  NEW_MESSAGE,
  NOT_REPLIED,
  PARKING_UNREACHED,
  UNBROKEN_SUBJECT,
  UNKNOWN,
  receiptPeople,
  rowOf,
  untoldOf,
  whatsAppLine,
  whatsAppOf,
  whatsAppCredits,
  whatsAppCreditsFor,
  TELL,
  ROSEWOOD,
  TICKS,
  changed,
  byName,
  checkOf,
  chipWords,
  countOf,
  draftOf,
  fill,
  freshId,
  many,
  messagesStateOf,
  noticeOf,
  outTitle,
  phoneProblem,
  reachFrom,
  reachLine,
  refusalOf,
  resendOf,
  rowsInOrder,
  showItems,
  showAfter,
  shownOf,
  whoOf,
  sectionsOf,
  seedOf,
  toldOf,
  waitingLine,
} from './messages.ts';
import { STOPPED_STATES } from './sendingStopped.ts';
import { SENT_TO_MESSAGES } from './messagesTo.ts';
import { CREDITS_WARNING_STATES } from './creditsWarning.ts';
import { REFUSAL_STATES } from './messagesRefusals.ts';
import { BOOK, GROUPS } from './messagesTo.ts';
import { INVITE_STATES } from './messagesInvite.ts';
import { NOTICE_STATES } from './messagesNotice.ts';
import { FAILED_STATES } from './messagesFailedStates.ts';
import { TELL_STATES } from './messagesTellStates.ts';
import { WAITS_STATES } from './messagesWaits.ts';
import { HELD_STATES } from './messagesHeld.ts';
import { COUNT_STATES } from './messagesCount.ts';
import { EDIT_COUNT_STATES, INVITE_COUNT_STATES } from './messagesPreviewCount.ts';
import { SMS_STATES } from './messagesSms.ts';
import { CHOOSE_STATES } from './messagesChoose.ts';
import { BELL_STATES } from './bellFeed.ts';
import { CANNOT_TEXT_STATES } from './cannotText.ts';
import { NOT_CANCELLED_STATES } from './messagesNotCancelled.ts';
import { CANCELLED_AWAY_STATES } from './messagesAway.ts';
import {
  FOLLOW_CHECK_STATES,
  INVITE_ALL_CHECK_STATES,
  INVITE_CHECK_STATES,
  MESSAGE_CHECK_STATES,
} from './messagesSendCheck.ts';
import { MEAL_STATES } from './messagesMeal.ts';
import { RECEIPT_STATES } from './messagesReceipts.ts';
import { SEAT_STATES } from './messagesSeats.ts';
import { SHORT_WINDOW_STATES } from './messagesShortWindow.ts';
import { USE_ANSWER_STATES } from './messagesUseAnswer.ts';
import { UNCONFIRMED_STATES } from './messagesUnconfirmed.ts';

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

describe('Messaging B · Conversations, the rules (sc-31371)', () => {
  it('has the spec’s 42 states, the notice’s 3, Who it reached’s 8, sc-3942’s 3, sc-3960’s 13, sc-3963’s 9, sc-3950’s 3, sc-3954’s 6, sc-3976’s 30, sc-3971’s 16, sc-3946’s 7, sc-3966’s 7 more, sc-45251’s 14, sc-3978’s 6, sc-4330’s 49, sc-219127’s 4 and sc-183315’s 3 with sc-171830’s 2 WhatsApp-only waits and #182411’s 2 texts-only waits, sc-46343’s 24, sc-3942’s 5 refusals, its 10 Choose guests and sc-3974’s list that did not load and its 5 automatic send states, sc-83081’s bell with its 11 and sc-84143’s one, sc-115363’s 3, sc-3932’s 15, sc-134137’s 9, sc-134174’s 7, sc-4329’s 4 Before you come sends, sc-156159’s 5 stopped states, sc-162660’s 2 To row states, sc-163882’s 15 credits warnings, sc-3966’s 2 resends, one that left some out and one short of credits for Ask an owner, its 2 sent on their page only, sc-171229’s 5 past the hourly limit, ux #172989’s 5 New messages cancelled elsewhere, sc-172092’s 2 with Before you come switched off, sc-174692’s 2 with nobody left, sc-3976’s 3 for a message to many marked done, sc-178356’s 2 follow-ups counting only guests still on the list, sc-178811’s 2 Invitation states with a guest list that did not load, sc-163997’s check with the reminders’ SMS box, #179022’s 8 requests that did not go, sc-182975’s 3 Write it once states with a guest list that did not load, sc-184409’s 3 follow-ups refused with nobody left, sc-181859’s 3 checks with the reminders’ WhatsApp box, sc-201616’s 15 for guests we can’t text, sc-203614’s 12 while To is counted, sc-203924’s 8 follow-ups whose Cancel is not yet confirmed, sc-204301’s 9 follow-up checks, sc-204340’s 9 for a new message and 12 for an invitation, sc-204243’s 19 while Preview waits for its guests, sc-205047’s 3 with a receipt under each message, sc-207882’s preview that loads late, sc-207881’s 5 in a short window, sc-216614’s 8 for guests who owe a meal choice, sc-216615’s 10 for guests whose party needs a seat and sc-224271’s 16, in order, each linked once from the demo home', () => {
    const keys = MESSAGE_STATES.map((one) => one.key);

    expect(keys).toHaveLength(559);
    expect(keys.slice(299, 304)).toEqual(REFUSAL_STATES.map((one) => one.key));
    expect(keys.slice(304, 314)).toEqual(CHOOSE_STATES.map((one) => one.key));
    expect(keys[314]).toBe('notLoaded');
    expect(keys.slice(315, 320)).toEqual([
      'automaticSent',
      'automaticSentOpen',
      'automaticSentLoading',
      'automaticSentBoth',
      'automaticSentWhatsApp',
    ]);
    expect(keys.slice(320, 333)).toEqual(['bell', ...BELL_STATES.map((one) => one.key)]);
    expect(keys.slice(333, 349)).toEqual(HELD_STATES.map((one) => one.key));
    expect(keys.slice(349, 358)).toEqual(SLOW_ANSWER_STATES.map((one) => one.key));
    expect(keys.slice(358, 365)).toEqual(NOT_CANCELLED_STATES.map((one) => one.key));
    expect(keys.slice(365, 369)).toEqual(BEFORE_SENT_STATES.map((one) => one.key));
    expect(keys.slice(369, 374)).toEqual(STOPPED_STATES.map((one) => one.key));
    expect(keys.slice(374, 376)).toEqual(['toRowAll', 'toRowSaved']);
    expect(keys.slice(376, 393)).toEqual(CREDITS_WARNING_STATES.map((one) => one.key));
    expect(keys.slice(393, 395)).toEqual(['resendLeftOut', 'resendShortAsk']);
    expect(keys.slice(395, 397)).toEqual(['sentPageOnly', 'sentPageOnlyResent']);
    expect(keys.slice(397, 402)).toEqual(CANCELLED_AWAY_STATES.map((one) => one.key));
    expect(keys.slice(402, 404)).toEqual(BEFORE_OFF_STATES.map((one) => one.key));
    expect(keys.slice(404, 406)).toEqual(['invitedGone', 'invitedGoneReached']);
    expect(keys.slice(406, 409)).toEqual(['manyNeedsYou', 'manyDone', 'manyDoneReadOnly']);
    expect(keys.slice(409, 415)).toEqual(CANCEL_BESIDE_STATES.map((one) => one.key));
    expect(keys.slice(415, 417)).toEqual(['followFewer', 'followGone']);
    expect(keys.slice(417, 425)).toEqual(FAILED_STATES.map((one) => one.key));
    expect(keys.slice(425, 428)).toEqual([
      'composeListFailed',
      'composeListFailedAgain',
      'composeListFailedNobody',
    ]);
    expect(keys.slice(428, 432)).toEqual(FOLLOW_REFUSED_STATES.map((one) => one.key));
    expect(keys.slice(432, 447)).toEqual(CANNOT_TEXT_STATES.map((one) => one.key));
    expect(keys.slice(447, 459)).toEqual(COUNT_STATES.map((one) => one.key));
    expect(keys.slice(459, 467)).toEqual(UNCONFIRMED_STATES.map((one) => one.key));
    expect(keys.slice(467, 476)).toEqual(FOLLOW_CHECK_STATES.map((one) => one.key));
    expect(keys.slice(476, 485)).toEqual(MESSAGE_CHECK_STATES.map((one) => one.key));
    expect(keys.slice(485, 493)).toEqual(INVITE_CHECK_STATES.map((one) => one.key));
    expect(keys.slice(493, 497)).toEqual(INVITE_ALL_CHECK_STATES.map((one) => one.key));
    expect(keys.slice(497, 508)).toEqual(INVITE_COUNT_STATES.map((one) => one.key));
    expect(keys.slice(508, 516)).toEqual(EDIT_COUNT_STATES.map((one) => one.key));
    expect(keys.slice(516, 519)).toEqual(RECEIPT_STATES.map((one) => one.key));
    expect(keys[519]).toBe('invitePreviewHeld');
    expect(keys.slice(520, 525)).toEqual(SHORT_WINDOW_STATES.map((one) => one.key));
    expect(keys.slice(525, 533)).toEqual(MEAL_STATES.map((one) => one.key));
    expect(keys.slice(533, 543)).toEqual(SEAT_STATES.map((one) => one.key));
    expect(keys.slice(543, 559)).toEqual(USE_ANSWER_STATES.map((one) => one.key));
    expect(keys.slice(103, 106)).toEqual(['whatsAppLine', 'checkWhatsApp', 'whatsAppRead']);
    expect(keys.slice(106, 112)).toEqual([
      'channelsWrite',
      'channelsCheck',
      'channelsCant',
      'channelsSeeAll',
      'channelsMany',
      'channelsNone',
    ]);
    expect(keys.slice(112, 125)).toEqual([
      'reasons',
      'trySms',
      'trySmsQuiet',
      'trySmsShort',
      'trySmsSent',
      'closedReached',
      'tellWhatsApp',
      'tellQuestion',
      'tellNotSaved',
      'reachedQuiet',
      'unbrokenSubject',
      'tallMessage',
      'tallFollowUp',
    ]);
    expect(keys.slice(125, 136)).toEqual(WAITS_STATES.map((one) => one.key));
    expect(keys.slice(136, 168)).toEqual(NOTICE_STATES.map((one) => one.key));
    expect(keys.slice(168, 187)).toEqual(INVITE_STATES.map((one) => one.key));
    expect(keys.slice(187, 194)).toEqual(SMS_STATES.map((one) => one.key));
    expect(keys.slice(217, 275)).toEqual(TELL_STATES.map((one) => one.key));
    expect(keys.slice(0, 3)).toEqual(['first', 'loading', 'inUse']);
    expect(keys.slice(7, 11)).toEqual([
      'channelReply',
      'noticeCost',
      'noticeWaits',
      'noticeNotSent',
    ]);
    expect(keys.slice(26, 29)).toEqual(['scheduled', 'invitedReached', 'sentReached']);
    expect(keys.slice(57, 61)).toEqual([
      'tellPlace',
      'closedDraft',
      'closedDraftAnswer',
      'closedEnded',
    ]);
    expect(keys.slice(keys.indexOf('insert'), keys.indexOf('insert') + 17)).toEqual([
      'insert',
      'previewAs',
      'previewGreetAs',
      'previewChose',
      'previewLoading',
      'previewFailed',
      'previewGone',
      'previewGoneLast',
      'previewMarkup',
      'typedBraces',
      'previewBraces',
      'noTokens',
      'previewNobody',
      'editConflict',
      'editSent',
      'editCancelled',
      'editTooLate',
    ]);
    expect(new Set(keys).size).toBe(559);
    expect(
      MESSAGES_PAGES.flatMap((page) => page.states.map((one) => one.to)).filter(
        (to) => !to.includes('/messages/automatic'),
      ),
    ).toEqual(keys.map((key) => `/demo/events/evt-wed-4/messages?state=${key}`));
    expect(messagesStateOf('countdown')).toBe('countdown');
    expect(messagesStateOf('nope')).toBeNull();
    for (const key of keys) expect(seedOf(key), key).toBeDefined();
  });

  it('keeps the board’s English in the demo, every plural with its one and its other', () => {
    for (const [key, words] of Object.entries(MW)) {
      expect(words.trim(), key).not.toBe('');
      if (key.endsWith('_one')) expect(MW, key).toHaveProperty(key.replace(/_one$/u, '_other'));
      if (key.endsWith('_other')) expect(MW, key).toHaveProperty(key.replace(/_other$/u, '_one'));
    }
  });

  it('sorts the list into Needs you, Scheduled and Done', () => {
    const sections = sectionsOf(seedOf('inUse'), GROUPS);

    expect(ids(sections.needs)).toEqual(['ines', 'lucia', 'kwame', 'unknown', 'parking']);
    expect(ids(sections.scheduled)).toEqual(['sched']);
    expect(ids(sections.done)).toEqual(['marta', 'invite']);
    expect(sections.needs[3]).toMatchObject({
      title: 'm.dubois@orange.fr',
      tag: { word: 'Not matched' },
    });
    expect(sections.needs[4]?.line).toBe(
      'To all guests · Folake Adeyemi · Email and SMS · Reached 131 of 142',
    );
    expect(sections.done[0]?.line).toBe(
      'On the guest’s page · Thank you, see you Thursday! · Done by Folake Adeyemi',
    );
    expect(sectionsOf(seedOf('first'), GROUPS).needs).toEqual([]);
  });

  it('previews a host’s answer as the guest’s page and its first line, with no You: (sc-3976, 18 Dec)', () => {
    const answered = seedOf('answered');
    const ines = answered.answers.ines?.[0];
    const twoLines = {
      ...answered,
      answers: { ines: [{ ...ines!, text: 'Of course.\nSee you Thursday.' }] },
    };

    expect(rowOf(answered, 'ines', GROUPS).line).toBe(
      'On the guest’s page · Of course. We will set a place for your son at your table.',
    );
    expect(rowOf(twoLines, 'ines', GROUPS).line).toBe('On the guest’s page · Of course.');
    expect(rowOf(answered, 'ines', GROUPS).line).not.toContain('You:');
  });

  it.each([
    ['at 80 characters, whole', `${'a'.repeat(39)} ${'b'.repeat(40)}`, null],
    ['over it, at a word', `${'a'.repeat(39)}, ${'b'.repeat(40)}`, `${'a'.repeat(39)}…`],
    ['over it, where a word ends', `${'a'.repeat(80)} b`, `${'a'.repeat(80)}…`],
    ['one long word', 'é'.repeat(10000), `${'é'.repeat(80)}…`],
    ['a family emoji, never split', '👨‍👩‍👧'.repeat(81), `${'👨‍👩‍👧'.repeat(80)}…`],
  ])('keeps a long answer’s preview short: %s (sc-224271)', (_, text, short) => {
    const answered = seedOf('answered');
    const ines = answered.answers.ines?.[0];
    const long = { ...answered, answers: { ines: [{ ...ines!, text }] } };

    expect(rowOf(long, 'ines', GROUPS).line).toBe(`On the guest’s page · ${short ?? text}`);
  });

  it('previews an answer to a matched sender as the guest’s page, not the email they wrote by (sc-3976, 18 Dec)', () => {
    const matched = { ...seedOf('answered'), matched: 'Camille Dubois' };
    const answer = {
      text: 'Yes, there is parking.\nThe gate opens at 17:00.',
      at: '09:20',
      stage: 'told' as const,
    };

    expect(rowOf(matched, 'unknown', GROUPS).line).toBe(`Email · ${UNKNOWN.text}`);
    expect(rowOf({ ...matched, answers: { unknown: [answer] } }, 'unknown', GROUPS).line).toBe(
      'On the guest’s page · Yes, there is parking.',
    );
  });

  it('counts sc-3976’s waiting and not matched for the sidebar, and a match makes a guest wait', () => {
    expect(waitingLine(seedOf('inUse'))).toEqual({
      line: '3 waiting · 1 not matched',
      name: 'Messages, 3 waiting, 1 not matched',
    });
    expect(waitingLine(seedOf('answered'))?.line).toBe('2 waiting · 1 not matched');
    expect(waitingLine(seedOf('matched'))?.line).toBe('4 waiting');
    expect(sectionsOf(seedOf('matched'), GROUPS).needs[3]).toMatchObject({
      title: 'Camille Dubois',
      tag: null,
    });
    expect(waitingLine(seedOf('first'))).toBeNull();
  });

  it('says who gets it, with Guests who… counted and refused when it matches nobody', () => {
    const none: Audience = { kind: 'who', conditions: [] };
    const both: Audience = { kind: 'who', conditions: ['coming', 'notReplied'] };

    expect(chipWords({ kind: 'all' }, BOOK)).toBe('All guests · 142');
    expect(chipWords(COMING, BOOK)).toBe('Coming · 96');
    expect(chipWords(NOT_REPLIED, BOOK)).toBe('Hasn’t replied · 25');
    expect(countOf(none, GROUPS)).toBeNull();
    expect(countOf(both, GROUPS)).toBe(0);
    expect(refusalOf(none, GROUPS)).toBe(MW.noCondition);
    expect(refusalOf(both, GROUPS)).toBe(MW.nobodyLine);
    expect(refusalOf(COMING, GROUPS)).toBeNull();
  });

  it('checks before it goes: who is told and how, who cannot be, and the credits (Web-1, Web-4)', () => {
    const coming = checkOf(COMING, TICKS, GROUPS);
    const all = checkOf({ kind: 'all' }, TICKS, GROUPS);
    const notReplied = checkOf(NOT_REPLIED, TICKS, GROUPS);
    const smsOff = checkOf(COMING, { email: true, sms: false, whatsApp: false }, GROUPS);

    expect(many('cannotUndo', coming.count)).toBe('Sending to 96 people cannot be undone.');
    expect(coming.pills.map((pill) => pill.count)).toEqual([92, 31]);
    expect(coming.told).toBe('Soirely tells them it is there by email and text.');
    expect(coming.cant.map((one) => one.name)).toEqual(['Tomás Ferreira', 'Joaquín Ruiz']);
    expect(coming.credits).toBe('Texts use 31 credits. Credits after sending: 1,469.');
    expect([all.count, all.cantTell, ...all.pills.map((pill) => pill.count)]).toEqual([
      142, 9, 124, 39,
    ]);
    expect(all.cant.map((one) => one.name)).toEqual(['Tomás Ferreira', 'Sophie Laurent']);
    expect(all.credits).toBe('Texts use 39 credits. Credits after sending: 1,461.');
    expect([notReplied.count, notReplied.cantTell]).toEqual([25, 1]);
    expect(notReplied.cant.map((one) => one.name)).toEqual(['Mei Lin Chen']);
    expect(notReplied.credits).toBe('Texts use 9 credits. Credits after sending: 1,491.');
    expect(smsOff.pills).toEqual([{ channel: 'email', count: 92 }]);
    expect(smsOff.smsOff).toBe('SMS is off, so 2 more can’t be told.');
    expect(smsOff.cantTell).toBe(4);
    expect(smsOff.cant.map((one) => one.why.join(' · '))).toEqual([
      'No email address · SMS is off',
      'No email address · SMS is off',
    ]);
    expect(smsOff.credits).toBe('Email uses no credits.');
    const both = checkOf(COMING, { ...TICKS, whatsApp: true }, GROUPS);

    expect(both.pills.map((pill) => pill.count)).toEqual([92, 28, 3]);
    expect(both.credits).toBe(
      'Texts and WhatsApp messages use 39 credits. Credits after sending: 1,461.',
    );
    expect(
      checkOf({ kind: 'all' }, { ...TICKS, whatsApp: true }, GROUPS).pills.map(
        (pill) => pill.count,
      ),
    ).toEqual([124, 35, 4]);
  });

  it('counts who it reached per person, grouped as sc-3966 counts them', () => {
    const reach = reachFrom(142, 87, PARKING_UNREACHED);

    expect(PARKING_UNREACHED.map((one) => one.name)).toEqual([
      'Tomás Ferreira',
      'Yuki Tanaka',
      'Oluwaseun Adebayo',
      'Amaka Eze',
      'Priyanka Nair',
      'Sophie Laurent',
      'Lars Johansson',
      'Fatima Zahra El Idrissi',
      'Diego Herrera',
      'Joaquín Ruiz',
      'Mei Lin Chen',
    ]);
    expect(reach.reached).toBe(131);
    expect(reachLine(reach)).toBe(
      '3 bounced · 2 not confirmed · 4 opted out · 2 no email or phone',
    );
  });

  it('fills the Greeting for the guest the preview shows', () => {
    expect(fill(NEW_MESSAGE.body, 'Kwame Mensah')).toBe(
      'Kwame Mensah, a few things before Thursday. Parking is on Marylebone Road, and the dress code is formal. If anything changes for you, answer here.',
    );
  });

  it('counts ten seconds down to Sending…, and Cancel puts the words back', () => {
    const writing = changed(seedOf('inUse'), { kind: 'compose', draft: draftOf(COMING) });
    const going = changed(writing, { kind: 'go' });

    expect(going.outs[0]).toMatchObject({ stage: 'countdown', left: 10 });
    expect(going.pane).toEqual({ kind: 'convo', id: 'new' });
    expect(rowsInOrder(sectionsOf(going, GROUPS))[0]?.line).toBe('Sending in 10…');

    let ticked = going;

    for (let second = 0; second < 9; second += 1) ticked = changed(ticked, { kind: 'tick' });
    expect(ticked.outs[0]?.left).toBe(1);

    const back = changed(ticked, { kind: 'cancel' });

    expect(back.outs).toEqual([]);
    expect(back.cancelled).toBe(true);
    expect(back.draft?.subject).toBe(NEW_MESSAGE.subject);
    expect(back.draft?.body).toEqual(NEW_MESSAGE.body);
    expect(changed(ticked, { kind: 'tick' }).outs[0]?.stage).toBe('sending');
  });

  it('puts a sent scheduled message that missed people in Needs you, tagged Not reached', () => {
    const seed = seedOf('editSent');
    const sent = {
      ...seed,
      scheds: seed.scheds.map((one) => ({ ...one, outcome: 'sent' as const })),
    };
    const sections = sectionsOf(sent, GROUPS);
    const row = sections.needs.find((one) => one.id === 'sched');

    expect(row).toMatchObject({
      line: 'To Guests who… Is coming · Folake Adeyemi · Email and SMS · Reached 94 of 96',
      tag: { kind: 'waiting', word: 'Not reached · 2' },
    });
    expect(ids(sections.needs)).toEqual(['sched', 'ines', 'lucia', 'kwame', 'unknown', 'parking']);
    expect(ids(sections.done)).not.toContain('sched');
  });

  it('names a message with no Subject by its first line, shortened, and keeps a follow-up after the sent one', () => {
    expect(outTitle({ subject: '', body: NEW_MESSAGE.body })).toBe(
      'Greeting, a few things before Thursday…',
    );
    expect(
      outTitle({ subject: ' ', body: [{ kind: 'text', text: 'Bring a coat.\nIt is cold.' }] }),
    ).toBe('Bring a coat.');
    expect(rowsInOrder(sectionsOf(seedOf('followUp'), GROUPS))[0]).toMatchObject({
      title: 'Parking and the dress code',
      line: 'Follow-up · To Guests who… Is coming · Folake Adeyemi · Email and SMS · Reached 20 of 96 so far',
      when: '10:05',
    });

    const followUp = seedOf('followUp').outs[1];

    const underEach = [
      ['parking', 'To all guests', 142],
      ['invite', 'To all guests', 142],
      ['receipts', 'To all guests', 142],
      ['replyBy', 'To Guests who… Hasn’t replied · Is in group: Family', 6],
    ] as const;

    for (const [thread, audience, count] of underEach) {
      const busy = seedOf('followUp');
      const to = thread === 'replyBy' ? SENT_TO_MESSAGES.replyBy.to : ({ kind: 'all' } as const);
      const under = (stage: 'countdown' | 'sending') =>
        rowOf(
          {
            ...busy,
            outs: followUp == null ? [] : [{ ...followUp, thread, to, stage, left: 7, soFar: 2 }],
          },
          thread,
          GROUPS,
        );

      expect(under('countdown')).toMatchObject({
        line: 'Follow-up · Sending in 7…',
        when: followUp?.at,
      });
      expect(under('sending').line).toBe(
        `Follow-up · ${audience} · Folake Adeyemi · Email and SMS · Reached 2 of ${count} so far`,
      );
    }
    expect(rowOf(seedOf('followUp'), 'invite', GROUPS).line).toBe(
      'To all guests · Folake Adeyemi · Email and SMS · Reached 140 of 142',
    );

    const sent = changed(seedOf('sent'), {
      kind: 'compose',
      draft: {
        ...draftOf(COMING, 'write', false, 'new'),
        body: [{ kind: 'text', text: 'One more thing.' }],
      },
    });
    const both = changed(sent, { kind: 'go' });

    expect(both.outs.map((out) => [out.thread, out.stage])).toEqual([
      ['new', 'sent'],
      ['new', 'countdown'],
    ]);
    expect(freshId(both)).toBe('new2');
  });

  it('schedules, edits, sends now and cancels a message for later', () => {
    const later = changed(seedOf('check'), { kind: 'schedule', day: '2026-11-05', time: '09:00' });

    expect(ids(sectionsOf(later, GROUPS).scheduled)).toEqual(['sched', 'sched2']);
    expect(sectionsOf(later, GROUPS).scheduled[1]?.line).toBe(
      'To Guests who… Is coming · Thu, Nov 5, 09:00',
    );

    const now = changed(seedOf('sendNow'), { kind: 'sendNow', id: 'sched' });

    expect(sectionsOf(now, GROUPS).scheduled).toEqual([]);
    expect(rowsInOrder(sectionsOf(now, GROUPS))[0]).toMatchObject({
      id: 'sched',
      line: 'Sending in 10…',
    });
    expect(sectionsOf(seedOf('scheduledCancelled'), GROUPS).done[0]).toMatchObject({
      id: 'sched',
      line: 'Cancelled by Folake Adeyemi at 09:46',
      tag: { kind: 'ended', word: 'Cancelled' },
    });
  });

  it('tells guests what a save changed: the event’s days, the start time, and the venue', () => {
    const wedding = sampleEvent('evt-wed-4');

    if (wedding == null) throw new Error('no sample wedding');

    expect(toldOf(wedding, { ...wedding, startsAt: '2026-11-05T17:30:00Z' })).toEqual([
      {
        field: 'start',
        item: 'New start time',
        line: 'The start time is now 17:30 (was 18:00).',
      },
    ]);
    expect(toldOf(wedding, { ...wedding, startsAt: '2026-11-06T18:00:00Z' })[0]?.line).toBe(
      'The dates are now Fri, Nov 6 – Sat, Nov 7 (was Thu, Nov 5 – Sat, Nov 7).',
    );
    expect(
      toldOf(wedding, { ...wedding, endsAt: '2026-11-08T00:00:00Z' }).map((told) => told.line),
    ).toEqual([]);
    expect(toldOf(wedding, { ...wedding, endsAt: '2026-11-08T15:00:00Z' })[0]?.line).toBe(
      'The dates are now Thu, Nov 5 – Sun, Nov 8 (was Thu, Nov 5 – Sat, Nov 7).',
    );
    expect(toldOf(wedding, { ...wedding, venue: ROSEWOOD })).toEqual([
      {
        field: 'venue',
        item: 'New venue',
        line: 'The venue is now Rosewood London (was The Landmark).',
        venue: true,
      },
    ]);
    expect(toldOf(wedding, wedding)).toEqual([]);
  });

  it('words a venue added, removed, or moved by its address alone, and never the same on both sides', () => {
    const wedding = sampleEvent('evt-wed-4');

    if (wedding == null) throw new Error('no sample wedding');

    const named = (address: string | null) => ({
      ...wedding,
      venue: { name: 'The Landmark', city: 'London', address },
    });
    const lines = (was: typeof wedding, now: typeof wedding) =>
      toldOf(was, now).map((told) => [told.item, told.line]);

    expect(toldOf({ ...wedding, venue: null }, { ...wedding, venue: ROSEWOOD })).toEqual([
      {
        field: 'venue',
        item: 'New venue',
        line: 'The venue is now Rosewood London.',
        venue: true,
      },
    ]);
    expect(lines(wedding, { ...wedding, venue: null })).toEqual([
      ['Venue to be confirmed', 'The venue is to be confirmed (was The Landmark).'],
    ]);
    expect(lines(named('22 Marylebone Road, London NW1 6JQ'), wedding)).toEqual([
      [
        'New venue',
        'The venue is now 222 Marylebone Road, London NW1 6JQ (was 22 Marylebone Road, London NW1 6JQ).',
      ],
    ]);
    expect(lines(named(null), wedding)).toEqual([
      ['Venue address added', 'The Landmark is at 222 Marylebone Road, London NW1 6JQ.'],
    ]);
    expect(lines(wedding, named(null))).toEqual([]);
    expect(lines({ ...wedding, venue: null }, { ...wedding, venue: null })).toEqual([]);
  });

  it('puts a message to many marked done at the top of Done, above a message sent since, as the app does', () => {
    const writing = changed(seedOf('manyNeedsYou'), { kind: 'compose', draft: draftOf(COMING) });
    let sent = changed(writing, { kind: 'go' });

    for (let second = 0; second < 10; second += 1) sent = changed(sent, { kind: 'tick' });
    sent = changed(sent, { kind: 'stage', from: 'sending', to: 'sent' });
    sent = changed(sent, { kind: 'open', id: 'parking' });
    sent = changed(sent, { kind: 'done', id: 'new', at: '10:04' });
    expect(ids(sectionsOf(sent, GROUPS).done)[0]).toBe('new');

    const done = sectionsOf(
      changed(sent, { kind: 'done', id: 'parking', at: '10:05' }),
      GROUPS,
    ).done;

    expect(ids(done).slice(0, 2)).toEqual(['parking', 'new']);
  });

  it('moves a conversation to Done and back, and a reply that arrives to the top', () => {
    const done = changed(seedOf('inUse'), { kind: 'done', id: 'kwame', at: '09:41' });

    expect(ids(sectionsOf(done, GROUPS).done)).toEqual(['kwame', 'marta', 'invite']);
    expect(
      ids(sectionsOf(changed(done, { kind: 'waiting', id: 'kwame' }), GROUPS).needs),
    ).toContain('kwame');

    const arrived = changed(seedOf('replyArrived'), { kind: 'arrive', id: 'lucia' });

    expect(ids(sectionsOf(seedOf('replyArrived'), GROUPS).needs)).not.toContain('lucia');
    expect(sectionsOf(arrived, GROUPS).needs[0]).toMatchObject({
      id: 'lucia',
      when: 'now',
      fresh: true,
    });
    expect(sectionsOf(changed(arrived, { kind: 'settle' }), GROUPS).needs[0]).toMatchObject({
      id: 'lucia',
      when: '09:41',
      fresh: false,
    });
  });

  it('counts a guest marked as told in person as reached', () => {
    const told = changed(seedOf('reached'), { kind: 'toldInPerson', id: 'amaka' });

    expect(told.unreached).toHaveLength(10);
    expect(reachFrom(142, 87, told.unreached).reached).toBe(132);
    expect(sectionsOf(told, GROUPS).needs.at(-1)?.tag?.word).toBe('Not reached · 10');
  });
});

describe('The notice’s cost before Send (sc-3976, pm on bm’s #31518)', () => {
  it('shows no cost for an email notice', () => {
    expect(noticeOf('ines', 'email', 1500, [])).toEqual({
      credits: 0,
      cost: null,
      waits: null,
      others: [],
    });
  });

  it('says what a WhatsApp or SMS notice costs and the credits after it', () => {
    expect(noticeOf('lucia', 'whatsApp', 1500, ['email']).cost).toBe(
      'This WhatsApp message uses 4 credits. Credits after sending: 1,496.',
    );
    expect(noticeOf('kwame', 'sms', 1500, ['email']).cost).toBe(
      'This text uses 9 credits. Credits after sending: 1,491.',
    );
    expect(noticeOf('lucia', 'whatsApp', 4, ['email'])).toMatchObject({ waits: null });
  });

  it('says it will wait when the credits won’t cover it, and offers the channels that can tell them now', () => {
    expect(noticeOf('lucia', 'whatsApp', 2, ['email'])).toEqual({
      credits: 4,
      cost: null,
      waits: '1 WhatsApp message will wait for credits.',
      others: ['email'],
    });
    expect(noticeOf('kwame', 'sms', 0, ['email']).waits).toBe(
      '1 SMS message will wait for credits.',
    );
    expect(noticeOf('lucia', 'whatsApp', 2, []).others).toEqual([]);
    expect(noticeOf('lucia', 'whatsApp', 2, ['email', 'sms']).others).toEqual(['email']);
  });

  it('takes the credits on Send, and holds the notice when they won’t cover it', () => {
    const paid = changed(seedOf('noticeCost'), { kind: 'answer', id: 'lucia', text: 'Yes.' });

    expect(paid.balance).toBe(1496);
    expect(paid.answers.lucia?.at(-1)).toMatchObject({ text: 'Yes.', stage: 'sending' });
    expect(paid.answers.lucia?.at(-1)?.notice).toBeUndefined();

    const held = changed(seedOf('noticeWaits'), { kind: 'answer', id: 'lucia', text: 'Yes.' });

    expect(held.balance).toBe(2);
    expect(held.answers.lucia?.at(-1)).toMatchObject({ notice: 'held' });

    const byEmail = changed(seedOf('noticeWaits'), {
      kind: 'answer',
      id: 'lucia',
      text: 'Yes.',
      by: 'email',
    });

    expect(byEmail.balance).toBe(2);
    expect(byEmail.answers.lucia?.at(-1)).toMatchObject({ by: 'email' });
    expect(byEmail.answers.lucia?.at(-1)?.notice).toBeUndefined();
  });

  it('keeps the guest waiting on today’s question when an earlier notice could not go', () => {
    const inbox = seedOf('noticeNotSent');

    expect(inbox.heldTooLong).toBe(true);
    expect(inbox.done).not.toContain('lucia');
    expect(inbox.answers.lucia).toBeUndefined();
    expect(inbox.balance).toBe(2);
  });
});

describe('Who it reached, its fixes, the filter and a resend (sc-3966)', () => {
  const reached = seedOf('reached');
  const joaquin = (inbox: typeof reached) =>
    whoOf(inbox, 'parking', 'parking', GROUPS).groups.flatMap((group) =>
      group.people.filter((one) => one.id === 'joaquin'),
    )[0];

  it('takes a phone number only with + and at least seven digits', () => {
    expect(phoneProblem('+46 70 123 45 67')).toBeNull();
    expect(phoneProblem('070 123 45 67')).toBe(
      'That does not look like a phone number. Start with + and the country code.',
    );
    expect(phoneProblem('+46 70')).toBe(MW.phoneShape);
  });

  it('keeps a saved address’s lines, says it has not been sent, and offers to send it', () => {
    const added = changed(reached, {
      kind: 'fixed',
      id: 'joaquin',
      thread: 'parking',
      fix: 'addEmail',
      address: 'joaquin.ruiz@gmail.com',
    });

    expect(joaquin(added)).toMatchObject({
      kind: 'none',
      fixes: [],
      offer: true,
      updated: ['An email address has been added since. Nothing has been sent to it yet.'],
    });
    expect(joaquin(added)?.lines[0]?.word).toBe('No email address');
    expect(
      whoOf(seedOf('addedPhone'), 'parking', 'parking', GROUPS)
        .groups.flatMap((group) => group.people)
        .find((one) => one.id === 'lars')?.updated,
    ).toEqual(['A phone number has been added since. Nothing has been sent to it yet.']);
  });

  it('after Not now keeps the line, gives back the other fixes, and counts them in a resend', () => {
    const later = changed(seedOf('added'), { kind: 'notNow', id: 'joaquin', thread: 'parking' });

    expect(joaquin(later)).toMatchObject({ offer: false, fixes: ['addPhone', 'toldInPerson'] });
    expect(joaquin(later)?.updated).toHaveLength(1);
    expect(resendOf(reached, 'parking', TICKS, GROUPS)).toEqual({
      waiting: 11,
      count: 3,
      inProgress: 0,
      held: 0,
      unconfirmed: 2,
      still: 8,
      cant: [
        'Joaquín Ruiz · No email address · No phone number',
        'Sophie Laurent · Unsubscribed · Stopped texts',
      ],
      credits: 2,
      whatsAppCredits: 0,
      texts: 2,
      whatsApps: 0,
    });
    expect(resendOf(later, 'parking', TICKS, GROUPS)).toMatchObject({ count: 4, still: 7 });
  });

  it('sends a saved address again: its channel’s line Sent, and the person In progress', () => {
    const sent = changed(seedOf('added'), { kind: 'sendAgain', id: 'joaquin', thread: 'parking' });

    expect(joaquin(sent)).toMatchObject({ kind: 'inProgress', fixes: ['toldInPerson'] });
    expect(joaquin(sent)?.lines[0]).toEqual({
      mark: 'sent',
      word: 'Email · Sent · 09:44',
      why: 'joaquin.ruiz@gmail.com',
    });
    expect(joaquin(sent)?.updated).toBeUndefined();
    expect(resendOf(sent, 'parking', TICKS, GROUPS).waiting).toBe(10);
  });

  it('marks a guest as told in person, reached and in Marked as told, and Undo puts them back', () => {
    const told = seedOf('told');
    const who = whoOf(told, 'parking', 'parking', GROUPS);

    expect(who.reach.reached).toBe(132);
    expect(shownOf(who, 'told').groups[0]?.people.map((one) => one.lines.at(-1))).toEqual([
      {
        mark: 'delivered',
        word: 'Marked as told by Folake Adeyemi · 09:44',
      },
    ]);
    expect(resendOf(told, 'parking', TICKS, GROUPS)).toMatchObject({ count: 2, unconfirmed: 1 });

    const undone = changed(told, { kind: 'undoTold', id: 'amaka', thread: 'parking' });

    expect(undone.unreached.map((one) => one.id)).toEqual(reached.unreached.map((one) => one.id));
    expect(whoOf(undone, 'parking', 'parking', GROUPS).reach.reached).toBe(131);
  });

  it('filters by group, each choice counted', () => {
    const who = whoOf(reached, 'parking', 'parking', GROUPS);

    expect(showItems(who).map((item) => `${item.word} · ${item.count}`)).toEqual([
      'Everyone · 142',
      'Not reached · 11',
      'Bounced · 3',
      'Not confirmed · 2',
      'Opted out · 4',
      'No email or phone · 2',
      'Reached · 131',
      'Marked as told · 0',
    ]);
    expect(shownOf(who, 'bounced')).toMatchObject({ heading: 'Bounced · 3' });
    expect(shownOf(who, 'bounced').groups.map((group) => group.key)).toEqual(['bounced']);
    expect(shownOf(who, 'reached').groups[0]).toMatchObject({ count: 131, more: 129 });
    expect(shownOf(who, 'notReached').heading).toBe('Not reached · 11');
    expect(
      showItems(whoOf(seedOf('sentReached'), 'new', 'new', GROUPS)).map(
        (item) => `${item.word} · ${item.count}`,
      ),
    ).toEqual([
      'Everyone · 96',
      'Not reached · 58',
      'In progress · 56',
      'Can’t be told · 2',
      'Reached · 38',
      'Marked as told · 0',
    ]);
  });

  it('checks a resend of an invitation or a message just sent with nobody to tell yet', () => {
    expect(resendOf(seedOf('resendInvited'), 'invite', TICKS, GROUPS)).toEqual({
      waiting: 2,
      count: 0,
      inProgress: 0,
      held: 0,
      unconfirmed: 0,
      still: 2,
      cant: [
        'Joaquín Ruiz · No email address · No phone number',
        'Mei Lin Chen · No email address · No phone number',
      ],
      credits: 0,
      whatsAppCredits: 0,
      texts: 0,
      whatsApps: 0,
    });
    expect(resendOf(seedOf('resendSent'), 'new', TICKS, GROUPS)).toMatchObject({
      waiting: 2,
      count: 0,
      cant: [
        'Tomás Ferreira · Address is bouncing · No phone number',
        'Joaquín Ruiz · No email address · No phone number',
      ],
    });
    expect(
      resendOf(
        changed(seedOf('resendSent'), { kind: 'toldInPerson', id: 'joaquin', thread: 'new' }),
        'new',
        TICKS,
        GROUPS,
      ).waiting,
    ).toBe(1);
  });

  it('names why each one still can’t be told on the ticked channels only', () => {
    const cant = (state: 'resendSent' | 'resendLeftOut', email: boolean, sms: boolean) =>
      resendOf(
        seedOf(state),
        state === 'resendSent' ? 'new' : 'parking',
        { email, sms, whatsApp: false },
        GROUPS,
      ).cant;

    expect(cant('resendSent', true, false)).toEqual([
      'Tomás Ferreira · Address is bouncing',
      'Joaquín Ruiz · No email address',
    ]);
    expect(cant('resendSent', false, true)).toEqual([
      'Tomás Ferreira · No phone number',
      'Joaquín Ruiz · No phone number',
    ]);
    expect(cant('resendLeftOut', true, true)).toEqual([
      'Tomás Ferreira · This address doesn’t exist (5.1.1) · No phone number',
      'Diego Herrera · Reported an earlier email as spam · Stopped texts',
      'Joaquín Ruiz · No email address · No phone number',
      'Mei Lin Chen · No email address · No phone number',
    ]);
  });

  it('counts a person in a resend once a new address is saved, Send again or Not now or neither', () => {
    for (const state of ['fixed', 'notNow', 'added', 'addedPhone'] as const)
      expect(resendOf(seedOf(state), 'parking', TICKS, GROUPS)).toMatchObject({
        waiting: 11,
        count: 4,
        still: 7,
      });
  });

  it('keeps a saved address the guest’s on every message, sent again on one message only', () => {
    const saved = changed(seedOf('invitedReached'), {
      kind: 'fixed',
      id: 'joaquin',
      thread: 'parking',
      fix: 'addEmail',
      address: 'joaquin.ruiz@gmail.com',
    });
    const onInvite = (inbox: typeof saved) =>
      whoOf(inbox, 'invite', 'invite', GROUPS).groups.flatMap((group) =>
        group.people.filter((one) => one.id === 'joaquin'),
      )[0];

    expect(onInvite(saved)).toMatchObject({ offer: true, updated: [MW.emailAddedSince] });
    expect(resendOf(saved, 'invite', TICKS, GROUPS)).toMatchObject({ count: 1, still: 1 });

    const sent = changed(saved, { kind: 'sendAgain', id: 'joaquin', thread: 'parking' });

    expect(joaquin(sent)?.kind).toBe('inProgress');
    expect(onInvite(sent)).toMatchObject({ kind: 'none', offer: true });
  });

  it('offers Mark as told in person on every not-reached row, Bounced and In progress included', () => {
    const rows = [
      ...shownOf(whoOf(reached, 'parking', 'parking', GROUPS), 'notReached').groups,
      ...shownOf(whoOf(seedOf('sentReached'), 'new', 'new', GROUPS), 'notReached').groups,
    ].flatMap((group) => group.people);

    expect(rows.map((one) => one.name)).toContain('Yuki Tanaka');
    expect(rows.filter((one) => !one.fixes.includes('toldInPerson'))).toEqual([]);

    const kwame = changed(seedOf('sentReached'), {
      kind: 'toldInPerson',
      id: 'kwame',
      thread: 'new',
    });
    const who = whoOf(kwame, 'new', 'new', GROUPS);

    expect(who.reach.reached).toBe(39);
    expect(shownOf(who, 'inProgress').heading).toBe('In progress · 55');
    expect(shownOf(who, 'told').groups[0]?.people.map((one) => one.name)).toEqual(['Kwame Mensah']);
  });

  it('counts the row mid-send as its Who it reached heading does, so far, open or closed (qa3, #195148)', () => {
    const sent = seedOf('sentReached');
    const kwame = changed(sent, { kind: 'toldInPerson', id: 'kwame', thread: 'new' });
    const closed = (inbox: typeof sent) => ({
      ...inbox,
      pane: { kind: 'convo' as const, id: 'new' as const },
    });

    expect(whoOf(sent, 'new', 'new', GROUPS).reach.reached).toBe(38);
    expect(whoOf(kwame, 'new', 'new', GROUPS).reach.reached).toBe(39);
    expect(rowOf(sent, 'new', GROUPS).line).toMatch(/· Reached 38 of 96 so far$/u);
    expect(rowOf(kwame, 'new', GROUPS).line).toMatch(/· Reached 39 of 96 so far$/u);
    expect(rowOf(closed(sent), 'new', GROUPS).line).toMatch(/· Reached 38 of 96 so far$/u);
    expect(rowOf(closed(kwame), 'new', GROUPS).line).toMatch(/· Reached 39 of 96 so far$/u);
    expect(seedOf('reachedQuiet').outs.map((out) => out.stage)).toEqual(['sending']);
    expect(seedOf('reachedSmsFailed').outs.map((out) => out.stage)).toEqual(['sending']);
  });

  it('keeps the Filter until the group shown is left with nobody, then Not reached, then Everyone', () => {
    const tell = (inbox: typeof reached, ...ids: string[]) =>
      ids.reduce((now, id) => changed(now, { kind: 'toldInPerson', id, thread: 'parking' }), inbox);
    const after = (inbox: typeof reached, show: Parameters<typeof showAfter>[1]) =>
      showAfter(whoOf(inbox, 'parking', 'parking', GROUPS), show);

    expect(after(tell(reached, 'amaka'), 'notConfirmed')).toBe('notConfirmed');
    expect(after(tell(reached, 'amaka', 'priyanka'), 'notConfirmed')).toBe('notReached');
    expect(after(tell(reached, 'amaka', 'priyanka'), 'told')).toBe('told');

    const all = tell(reached, ...PARKING_UNREACHED.map((one) => one.id));

    expect(after(all, 'bounced')).toBe('everyone');
    expect(shownOf(whoOf(all, 'parking', 'parking', GROUPS), 'notReached')).toEqual({
      heading: 'Not reached · 0',
      groups: [],
      empty: 'Nobody is left to reach.',
    });
  });

  it('says in each always-offered choice’s own words that nobody is in it', () => {
    const who = whoOf(reached, 'parking', 'parking', GROUPS);

    expect(shownOf(who, 'told')).toMatchObject({
      heading: 'Marked as told · 0',
      empty: 'No notices recorded yet.',
    });
    expect(shownOf(who, 'bounced').empty).toBeNull();
    expect(EMPTY_LINE).toEqual({
      notReached: 'Nobody is left to reach.',
      reached: 'Nobody has been reached yet.',
      told: 'No notices recorded yet.',
    });
  });

  it('gives an invitation the Filter, with its Reached drawn', () => {
    const who = whoOf(seedOf('invitedReached'), 'invite', 'invite', GROUPS);

    expect(showItems(who).map((item) => `${item.word} · ${item.count}`)).toEqual([
      'Everyone · 142',
      'Not reached · 2',
      'No email or phone · 2',
      'Reached · 140',
      'Marked as told · 0',
    ]);
    expect(shownOf(who, 'reached').groups[0]).toMatchObject({ count: 140, more: 138 });
  });
});

describe('Scheduled for later’s time field', () => {
  const css = readFileSync(join(import.meta.dirname, 'messages.css'), 'utf8');
  const start = css.indexOf('\n.mg-when-field.is-time {');
  const rule = css.slice(start, css.indexOf('}', start));

  it('takes the width its locale’s format needs, so 06:00 PM shows whole', () => {
    expect(rule).toMatch(/\sflex: 0 0 auto;/u);
    expect(rule).toMatch(/\smin-width: 120px;/u);
    expect(rule).not.toMatch(/\swidth:/u);
  });
});

describe('A Subject with nowhere to break, in All messages (sc-3942, #93853)', () => {
  const css = readFileSync(join(import.meta.dirname, 'messages.css'), 'utf8');
  const ruleOf = (selector: string): string => {
    const start = css.indexOf(`\n${selector} {`);
    return css.slice(start, css.indexOf('}', start));
  };

  it('keeps the whole Subject on the row, which the row clamps to two lines', () => {
    expect([...UNBROKEN_SUBJECT]).toHaveLength(150);
    expect(UNBROKEN_SUBJECT).toMatch(/^\S+$/u);
    expect(rowsInOrder(sectionsOf(seedOf('unbrokenSubject'), GROUPS))[0]?.title).toBe(
      UNBROKEN_SUBJECT,
    );
    expect(ruleOf('.mg-row .desk-row-name')).toMatch(/\s-webkit-line-clamp: 2;/u);
    expect(ruleOf('.mg-row .desk-row-name')).toMatch(/\sline-clamp: 2;/u);
  });

  it('shows it whole in the conversation’s head, broken anywhere', () => {
    expect(ruleOf('.mg-head h2')).toMatch(/\soverflow-wrap: anywhere;/u);
  });
});

describe('Messaging B · WhatsApp only to guests who agreed (sc-3950)', () => {
  const ALL: Audience = { kind: 'all' };
  const ALL_TICKED = { email: true, sms: true, whatsApp: true };

  it('says who WhatsApp reaches, then who it can’t, each counted once, a 0 part left out', () => {
    expect(whatsAppLine(ALL)).toBe(
      'WhatsApp reaches 4 of 142 · 102 have no mobile number, 2 stopped WhatsApp and 34 haven’t agreed to WhatsApp',
    );
    expect(whatsAppLine(COMING)).toBe(
      'WhatsApp reaches 3 of 96 · 65 have no mobile number, 1 stopped WhatsApp and 27 haven’t agreed to WhatsApp',
    );
    expect(whatsAppLine(NOT_REPLIED)).toBe(
      'WhatsApp reaches 1 of 25 · 16 have no mobile number and 8 haven’t agreed to WhatsApp',
    );
    expect(many('noMobile', 1)).toBe('1 has no mobile number');
    expect(many('notAgreedWhatsApp', 1)).toBe('1 hasn’t agreed to WhatsApp');
    expect(many('stoppedCount', 2)).toBe('2 stopped WhatsApp');
  });

  it('sums WhatsApp’s credits by each number’s country, not one a message', () => {
    expect([ALL, COMING, NOT_REPLIED].map((to) => whatsAppOf(to).credits)).toEqual([13, 11, 2]);

    const check = checkOf(ALL, ALL_TICKED, GROUPS);

    expect(check.pills.map((pill) => pill.count)).toEqual([124, 35, 4]);
    expect(check.cantTell).toBe(9);
    expect(check.credits).toBe(
      'Texts and WhatsApp messages use 48 credits. Credits after sending: 1,452.',
    );
    expect(check.whatsApp).toBe(whatsAppLine(ALL));
    expect(checkOf(ALL, TICKS, GROUPS).whatsApp).toBeNull();
    expect(checkOf(NOT_REPLIED, { ...TICKS, sms: false, whatsApp: true }, GROUPS).credits).toBe(
      'Texts and WhatsApp messages use 2 credits. Credits after sending: 1,498.',
    );
  });

  it('tells each guest on every ticked channel that reaches them, and nobody with none (sc-3954)', () => {
    const none = { email: false, sms: false, whatsApp: false };
    const nothing = checkOf(COMING, none, GROUPS);

    expect(nothing.told).toBe(
      'Soirely tells nobody it is there. Guests see it only if they open their page.',
    );
    expect([nothing.pills, nothing.cantTell, nothing.credits, nothing.instead]).toEqual([
      [],
      0,
      null,
      null,
    ]);
    expect(checkOf(COMING, ALL_TICKED, GROUPS).instead).toBe('3 by WhatsApp instead of SMS');
    expect(checkOf(NOT_REPLIED, ALL_TICKED, GROUPS).instead).toBe('1 by WhatsApp instead of SMS');
    expect(checkOf(COMING, { ...none, whatsApp: true }, GROUPS).instead).toBeNull();
    expect(
      [
        { ...none, sms: true },
        { ...none, whatsApp: true },
        { ...none, sms: true, whatsApp: true },
      ].flatMap((ticks) => [COMING, ALL, NOT_REPLIED].map((to) => untoldOf(to, ticks).length)),
    ).toEqual([65, 103, 16, 93, 138, 24, 65, 103, 16]);
    expect(untoldOf(ALL, { ...none, whatsApp: true }).slice(0, 2)).toEqual([
      { name: 'Amaka Eze', why: ['Has not agreed to WhatsApp', 'SMS is off'] },
      { name: 'Priyanka Nair', why: ['Has not agreed to WhatsApp', 'SMS is off'] },
    ]);
    const names = untoldOf(ALL, { ...none, whatsApp: true }).map((one) => one.name);

    expect(new Set(names).size).toBe(138);
    expect(byName(untoldOf(COMING, TICKS), 'en').map((one) => one.name)).toEqual([
      'Joaquín Ruiz',
      'Tomás Ferreira',
    ]);
  });

  it('counts each WhatsApp number at its country’s utility rate (sc-3928)', () => {
    expect(
      ['+234 802', '+55 21', '+52 55', '+44 7700', '+33 6', '+34 612', '+49 151', '+1 212'].map(
        (number) => whatsAppCredits(number),
      ),
    ).toEqual([2, 2, 2, 5, 5, 4, 9, 1]);
    expect(whatsAppCreditsFor(['lucia', 'kwame', 'duboise', 'rafael'])).toBe(13);
    expect(whatsAppCreditsFor(['ines'])).toBe(0);
    expect(TELL.credits).toBe(43);
  });

  it('reads each WhatsApp receipt: Sent, Delivered, Read with its time, then Failed', () => {
    const whatsApp = receiptPeople().map((one) => {
      const line = one.lines[1];

      return [line?.word, line?.why].filter((part) => part != null).join(' · ');
    });

    expect(receiptPeople().map((one) => one.name)).toEqual([
      'Lucía Ortega',
      'Duboise Akande',
      'Kwame Mensah',
      'Rafael Costa',
    ]);
    expect(receiptPeople().every((one) => one.lines[0]?.word === 'Email · Delivered')).toBe(true);
    expect(whatsApp).toEqual([
      'WhatsApp · Sent · 18:20',
      'WhatsApp · Delivered · 18:21',
      'WhatsApp · Read · 18:24',
      'WhatsApp · Failed',
    ]);
  });

  it('seeds the new message with WhatsApp ticked, and the receipts in Parking’s place', () => {
    expect(seedOf('whatsAppLine').draft).toMatchObject({ step: 'write', ticks: ALL_TICKED });
    expect(seedOf('checkWhatsApp').draft).toMatchObject({ step: 'check', ticks: ALL_TICKED });

    const read = seedOf('whatsAppRead');

    expect(read).toMatchObject({ pane: { kind: 'reached', of: 'receipts' } });
    expect(read.present).toContain('receipts');
    expect(read.present).not.toContain('parking');
    expect(rowOf(read, 'receipts', GROUPS)).toMatchObject({
      title: 'Parking at The Landmark',
      line: 'To all guests · Folake Adeyemi · Email and WhatsApp · Reached 124 of 142',
      tag: { word: 'Not reached · 18' },
    });
  });

  it('groups the four as WhatsApp · 4, never a filter, and gives WhatsApp’s reasons', () => {
    const who = whoOf(seedOf('whatsAppRead'), 'receipts', 'receipts', GROUPS);

    expect(who.groups.map((group) => `${group.name} · ${group.count}`)).toEqual([
      'WhatsApp · 4',
      'Can’t be told · 18',
      'Marked as told · 0',
      'Reached · 124',
    ]);
    expect(who.line).toBe('18 can’t be told');
    expect(showItems(who).map((item) => `${item.word} ${item.count}`)).toEqual([
      'Everyone 142',
      'Not reached 18',
      'Can’t be told 18',
      'Reached 124',
      'Marked as told 0',
    ]);
    expect(
      who.groups[1]?.people.map((one) =>
        one.lines
          .slice(0, -1)
          .map((line) => [line.word, line.why].filter((part) => part != null).join(' · ')),
      ),
    ).toEqual([
      ['Email · No email address', 'WhatsApp · Not sent · Has not agreed to WhatsApp'],
      ['Email · Not sent · Unsubscribed', 'WhatsApp · Not sent · Stopped WhatsApp'],
    ]);
    expect(who.waiting).toEqual([]);
  });
});

describe('A day’s Before you come, sent (sc-4329)', () => {
  it('counts one guest with no email address in the singular', () => {
    const one = BEFORE_SENT.beforeSentEmailOnly.unreached.slice(0, 1);
    const reach = reachFrom(10, 0, one);

    expect(reachLine(reach, 'Reached 9 of 10')).toBe('Reached 9 of 10 · 1 with no email address');
  });

  it('has the spec’s 12 coming in each state, none of them twice', () => {
    for (const { key } of BEFORE_SENT_STATES) {
      const sent = BEFORE_SENT[key];
      const names = [...sent.unreached, ...sent.reached].map((one) => one.name);

      expect(new Set(names).size, key).toBe(12);
    }
  });

  it('spends the 34 credits on the guests with no email first, at each one’s own rate, as the app does', () => {
    const sent = BEFORE_SENT.beforeSentPartial;
    const last = (name: string) =>
      [...sent.unreached, ...sent.reached].find((one) => one.name === name)?.lines.at(-1)?.word;

    expect(autoSendOf({ autoBefore: 'beforeSentPartial' }).sum).toBe('Reached 12 of 12');
    expect(['Joaquín Ruiz', 'Chidi Okeke', 'Mei Lin Chen'].map(last)).toEqual([
      'SMS · Delivered',
      'WhatsApp · Delivered',
      'SMS · Delivered',
    ]);
    expect(['Kwame Mensah', 'Lucía Ortega'].map(last)).toEqual(['SMS · Held', 'WhatsApp · Held']);
  });
});

describe('Before you come’s resend, sent (sc-159881)', () => {
  const rowOfName = (inbox: ReturnType<typeof seedOf>, name: string) =>
    whoOf(inbox, 'before', 'auto', GROUPS)
      .groups.flatMap((group) => group.people.map((one) => ({ ...one, group: group.key })))
      .find((one) => one.name === name);
  const linesOfName = (inbox: ReturnType<typeof seedOf>, name: string) =>
    rowOfName(inbox, name)?.lines.map((line) => [line.word, line.why].filter(Boolean).join(' · '));
  const idOf = (inbox: ReturnType<typeof seedOf>, name: string) => rowOfName(inbox, name)?.id ?? '';

  it('emails an added address and texts the same guest when both are ticked, taking what the check showed', () => {
    const seeded = seedOf('beforeSentEmailOnly');
    const added = changed(seeded, {
      kind: 'fixed',
      id: idOf(seeded, 'Joaquín Ruiz'),
      thread: 'auto',
      fix: 'addEmail',
      address: 'j@example.com',
    });
    const ticks = { email: true, sms: true, whatsApp: false };
    const check = resendOf(added, 'auto', ticks, GROUPS, 'before');
    const sent = changed(added, { kind: 'resent', thread: 'auto', ticks });

    expect(check.count).toBe(3);
    expect(check.texts).toBe(3);
    expect(added.balance - sent.balance).toBe(check.credits);
    expect(linesOfName(sent, 'Joaquín Ruiz')).toEqual([
      'SMS · Sent · 09:41',
      'Email · Sent · 09:44 · j@example.com',
    ]);
    expect(linesOfName(sent, 'Mei Lin Chen')).toEqual([
      'SMS · Waiting until 09:00, their time',
      'No email address',
    ]);
    expect(rowOfName(sent, 'Joaquín Ruiz')?.group).toBe('inProgress');
  });

  it('tells a guest who agreed to WhatsApp there, at their country’s credits', () => {
    const seeded = seedOf('beforeSentEmailOnly');
    const ticks = { email: true, sms: true, whatsApp: true };
    const check = resendOf(seeded, 'auto', ticks, GROUPS, 'before');
    const sent = changed(seeded, { kind: 'resent', thread: 'auto', ticks });

    expect(check.whatsApps).toBe(1);
    expect(check.whatsAppCredits).toBeGreaterThan(0);
    expect(seeded.balance - sent.balance).toBe(check.credits);
    expect(linesOfName(sent, 'Chidi Okeke')?.[0]).toBe('WhatsApp · Sending…');
  });

  it('gives each still left the true reason for each ticked channel', () => {
    const seeded = seedOf('beforeSentEmailOnly');
    const emailAndWhatsApp = resendOf(
      seeded,
      'auto',
      { email: true, sms: false, whatsApp: true },
      GROUPS,
      'before',
    );

    expect(emailAndWhatsApp.cant.some((line) => line.startsWith('Chidi Okeke'))).toBe(false);
    expect(emailAndWhatsApp.cant).toContain(
      'Joaquín Ruiz · No email address · Has not agreed to WhatsApp',
    );
  });

  it('counts the record’s row in All messages as its Who it reached does, marks included', () => {
    const seeded = seedOf('beforeSentEmailOnly');
    const marked = changed(seeded, {
      kind: 'toldInPerson',
      id: idOf(seeded, 'Joaquín Ruiz'),
      thread: 'auto',
    });

    expect(rowOf(seeded, 'auto', GROUPS).line).toBe('Email · Reached 9 of 12');
    expect(rowOf(marked, 'auto', GROUPS).line).toBe('Email · Reached 10 of 12');
  });
});
