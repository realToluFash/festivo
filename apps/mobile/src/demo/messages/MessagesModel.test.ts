import { AUTO_SENT_BOTH, AUTO_SENT_WHATSAPP, autoSentHead, autoSentLine } from './AutoSentBoth.ts';
import { BELL_STATES } from './BellStates.ts';
import { CREDITS_STATES } from './CreditsWarning.ts';
import { init } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { NOTICE_STATES } from './NoticeStates.ts';

import {
  ANSWER_SECONDS,
  type Action,
  COUNTDOWN_SECONDS,
  GATES,
  NOT_SCHEDULED_AT,
  MESSAGES_STATES,
  type Messages,
  type RowId,
  answeredOf,
  badgeOf,
  blankDraft,
  channelsWords,
  checkOf,
  dayWords,
  draftLine,
  draftTitle,
  justNow,
  laterRefused,
  messageName,
  messagesStateOf,
  noticeCost,
  noticeCostOf,
  reduce,
  resultOf,
  rowDay,
  sampleDraft,
  sectionsOf,
  spokenAt,
  ownThreads,
  startOf,
  tellNowBy,
  tellingBy,
  toChip,
  lengthOf,
  overOf,
  queuedLine,
  linesUnder,
} from './MessagesModel.ts';
import { CANNOT_TEXT_STATES } from './CannotText.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  ANSWERS,
  AUTO_SENT,
  FOLLOW_UP,
  NOT_REACHED,
  PARKING_GROUPS,
  TO_FIGURES,
  TO_ORDER,
  TO_WORD,
  piecesOf,
} from './MessagesSample.ts';
import { W } from './MessagesWords.ts';
import { SMS_STATES } from './Sms.ts';
import { SOIRELY_STOP_STATES } from './SoirelyStop.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { filledAs } from './PreviewModel.ts';
import { PREVIEW_PEOPLE } from './PreviewSample.ts';
import { tellChange } from './TellChange.ts';
import { keepWhole, outsideToken, tokenText } from './TokenText.ts';
import { REASON_STATES } from './TrySms.ts';
import { HELD_STATES } from './Held.ts';
import { FOLLOW_AUDIENCE_STATES } from './FollowAudience.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);
const nameOf = (id: RowId) => (id.kind === 'draft' ? id.id : id.key);

describe('the states', () => {
  it('are the spec’s 42, the notice’s three, Who it reached’s eight, sc-32077’s nine, sc-3960’s, sc-3963’s, sc-3976’s 27, sc-46343’s 17, sc-3978’s, sc-3946’s, sc-3966’s seven, its two sent on their page only and its resend that left some out, sc-4330’s, sc-83081’s eleven, sc-84143’s one, sc-3974’s list that did not load and its five automatic send states, sc-107762’s three, sc-124562’s one, sc-126757’s nothing ticked, sc-134137’s nine, sc-3932’s 15, sc-134174’s three, sc-4329’s four Before you come sends and sc-172092’s two switched off, sc-31556’s 28, sc-152467’s three invitations, sc-174692’s two with nobody left, sc-156159’s four stops and sc-199878’s sent message under one, sc-163882’s fifteen warnings, sc-171229’s five past the hourly limit ux #172989’s five New messages cancelled elsewhere, sc-172489’s follow-up cancelled on Who it reached and sc-171830’s two WhatsApp-only waits and dev3 #177051’s two and #177348’s one for a message to many marked done, sc-178072’s six failed while a Cancel was held, and sc-178356’s two follow-ups counting only guests still on the list, and sc-176552’s one sending beside its row in Done, and sc-174692’s two Who it reached with guests since gone, and sc-179346’s gone guest’s follow-up in pt, and sc-183315’s one-guest mixed sheet, and sc-184409’s three follow-ups refused with nobody left, and sc-185392’s six follow-ups whose Cancel is not yet confirmed, and sc-4330’s three opened changes told by their own channels, and #187786’s answered guest writing again, and #188096’s long guest name, and sc-188197’s two follow-ups to conditions and to a group, and sc-199213’s long conditions and chosen guests, and sc-191106’s two to a group with nobody left, and sc-3978’s long name leaving More actions in the bar, its medium name beside it and its crowded bar, and sc-4330’s held texts in quiet hours, and sc-199878’s Send with no connection, and sc-201616’s ten with guests we cannot text, and sc-203546’s thirteen sends not yet confirmed and sc-216731’s two refused in quiet hours, and sc-203693’s 17 sent with notices held, and sc-219127’s four that ask about new dates, by both demos’ names and sc-205047’s three with a receipt under each message, and sc-219202’s 18 schedules not yet confirmed, and sc-224837’s eight countdowns slow to be confirmed, and sc-221370’s sixteen follow-ups not yet confirmed', () => {
    expect(MESSAGES_STATES).toHaveLength(470);
    const followAt = MESSAGES_STATES.indexOf('followUpWho');
    expect(MESSAGES_STATES.slice(followAt, followAt + 4)).toEqual([...FOLLOW_AUDIENCE_STATES]);
    expect(MESSAGES_STATES.slice(-30, -13)).toEqual([...CREDITS_STATES]);
    expect(MESSAGES_STATES.slice(-89, -84)).toEqual([...SOIRELY_STOP_STATES]);
    expect(MESSAGES_STATES.slice(-HELD_STATES.length - 38, -38)).toEqual([...HELD_STATES]);
    expect(MESSAGES_STATES.slice(-66, -54)).toEqual([...BELL_STATES]);
    expect(MESSAGES_STATES.slice(-75, -72)).toEqual(['titleFr', 'titleFrDraft', 'titleFrEnded']);
    expect(MESSAGES_STATES.slice(-72, -66)).toEqual([
      'cancelBesideSendOffline',
      'cancelBesideSendRefused',
      'cancelBesideScheduleOffline',
      'cancelBesideScheduleRefused',
      'cancelBesideCleared',
      'cancelBesideNone',
    ]);
    expect(MESSAGES_STATES.slice(-84, -75)).toEqual([
      'checkWaiting',
      'checkOffline',
      'checkRefused',
      'cancelHeld',
      'cancelThenSendFailed',
      'cancelThenScheduleFailed',
      'cancelThenSendFailedAgain',
      'cancelThenScheduleFailedAgain',
      'cancelThenNewFailed',
    ]);
    const reasonsAt = MESSAGES_STATES.indexOf('reasons');
    expect(MESSAGES_STATES.slice(reasonsAt, reasonsAt + 9)).toEqual([...REASON_STATES]);
    expect(MESSAGES_STATES.slice(MESSAGES_STATES.indexOf('sendWithout') + 1).slice(0, 34)).toEqual([
      ...NOTICE_STATES,
    ]);
    expect(MESSAGES_STATES.slice(154, 161)).toEqual([...SMS_STATES]);
    expect(MESSAGES_STATES.slice(161, 171)).toEqual([...CANNOT_TEXT_STATES]);
    expect(MESSAGES_STATES.slice(83, 86)).toEqual([
      'whatsAppLine',
      'checkWhatsApp',
      'whatsAppRead',
    ]);
    expect(MESSAGES_STATES.indexOf('tellPlace')).toBe(46);
    expect(MESSAGES_STATES.slice(7, 11)).toEqual([
      'channelReply',
      'noticeCost',
      'noticeWaits',
      'noticeNotSent',
    ]);
    expect(MESSAGES_STATES.slice(0, 3)).toEqual(['first', 'loading', 'inUse']);
    expect(MESSAGES_STATES.slice(29, 65)).toEqual([
      'invitedReached',
      'sentReached',
      'notMatched',
      'matchPicker',
      'matched',
      'later',
      'scheduledEdit',
      'sendNow',
      'cancelAsk',
      'scheduledCancelled',
      'fixed',
      'sentAgain',
      'checkAll',
      'checkNotReplied',
      'checkChannels',
      'noSubject',
      'followUp',
      'tellPlace',
      'added',
      'addedPhone',
      'notNow',
      'told',
      'filterMenu',
      'filtered',
      'resendInvited',
      'resendSent',
      'nobody',
      'longSubject',
      'longMessage',
      'closedDraft',
      'closedDraftAnswer',
      'closedEnded',
      'noManage',
      'noManageDraft',
      'noManageEnded',
      'forbidden',
    ]);
  });

  it('read from ?state=, and nothing else', () => {
    for (const state of MESSAGES_STATES) expect(messagesStateOf(state)).toBe(state);
    expect(messagesStateOf('live')).toBeNull();
    expect(messagesStateOf(undefined)).toBeNull();
  });

  it('each open where the boards draw them', () => {
    expect(startOf('first', false).phase).toBe('first');
    expect(startOf('loading', true).phase).toBe('loading');
    expect(startOf('inUse', true).open).toBeNull();
    expect(startOf('conversation', false).open).toEqual({ kind: 'guest', key: 'ines' });
    expect(startOf('channelReply', false).typed.kwame).toBe(
      'Formal: suits and long dresses are welcome.',
    );
    expect(startOf('to', false).picking).toBe(true);
    expect(startOf('check', false).draft?.step).toBe('check');
    expect(startOf('countdown', false).draft?.seconds).toBe(COUNTDOWN_SECONDS);
    expect(startOf('fix', true)).toMatchObject({ open: { kind: 'reached' }, fixing: true });
    expect(startOf('resend', false)).toMatchObject({
      open: { kind: 'many', key: 'parking' },
      resending: true,
    });
    expect(startOf('tell', false).telling).toBe(true);
    expect(startOf('untold', false).untold).toBe(true);
    expect(startOf('invited', false).open).toEqual({ kind: 'many', key: 'invite' });
    expect(MESSAGES_STATES.slice(-35, -30)).toEqual([
      'invitedNote',
      'invitedPlain',
      'invitedLoading',
      'invitedGone',
      'invitedGoneReached',
    ]);
    expect(startOf('invitedNote', true)).toMatchObject({
      open: { kind: 'many', key: 'invite' },
      inviteAs: 'note',
    });
    expect(startOf('invitedPlain', false)).toMatchObject({
      open: { kind: 'many', key: 'invite' },
      inviteAs: 'plain',
    });
    expect(startOf('invitedLoading', true)).toMatchObject({
      open: { kind: 'many', key: 'invite' },
      inviteAs: 'loading',
    });
    expect(startOf('invitedGone', false)).toMatchObject({
      open: { kind: 'many', key: 'invite' },
      inviteGone: true,
    });
    expect(startOf('invitedGoneReached', true)).toMatchObject({
      open: { kind: 'reached', of: 'invite' },
      inviteGone: true,
    });
    expect(startOf('invited', false).inviteAs).toBeUndefined();
    expect(startOf('scheduled', false)).toMatchObject({
      open: { kind: 'draft' },
      thread: { id: 'sched' },
    });
    expect(startOf('bell', false).bell).toBe(true);
    expect(startOf('creditsWarningBellMuted', false)).toMatchObject({
      bell: true,
      credits: 'creditsWarningBellMuted',
    });
  });

  it('keep Inês open beside the list on the iPad, and the list alone on the phone', () => {
    for (const state of ['replyArrived', 'untold', 'bell'] as const) {
      expect(startOf(state, true).open).toEqual({ kind: 'guest', key: 'ines' });
      expect(startOf(state, false).open).toBeNull();
    }
  });

  it('say Cancelled as a toast on the phone and a line in the stream on the iPad', () => {
    expect(startOf('cancelled', false).told).toBe(
      'Cancelled. Nothing was sent; your message is back in the box.',
    );
    expect(startOf('cancelled', true).draft?.cancelled).toBe(true);
  });
});

describe('the list', () => {
  it('sorts into Needs you · 5, Scheduled · 1 and Done, with the badge at 4', () => {
    const m = startOf('inUse', false);
    const sections = sectionsOf(m);

    expect(sections.needs.map(nameOf)).toEqual(['ines', 'lucia', 'kwame', 'unknown', 'parking']);
    expect(sections.scheduled).toHaveLength(1);
    expect(sections.done.map(nameOf)).toEqual(['marta', 'invite']);
    expect(sections.scheduled.map(nameOf)).toEqual(['sched']);
    expect(badgeOf(m)).toEqual({ waiting: 3, notMatched: 1, total: 4 });
  });

  it('puts an arriving reply first and the badge at 5', () => {
    const m = startOf('replyArrived', false);

    expect(sectionsOf(m).needs[0]).toEqual({ kind: 'guest', key: 'lucia' });
    expect(badgeOf(m)?.total).toBe(5);
  });

  it('keeps an answered guest in Done with no manual mark until they write again', () => {
    const answered = startOf('answered', false);
    expect(sectionsOf(answered).done[0]).toEqual({ kind: 'guest', key: 'ines' });
    expect(answeredOf(answered, 'ines')).toBe(true);
    expect(answered.done).not.toContain('ines');
    expect(badgeOf(answered)?.waiting).toBe(2);
    expect(reduce(answered, { type: 'markWaiting', key: 'ines' })).toBe(answered);

    const again = startOf('answeredWritesAgain', false);
    expect(sectionsOf(again).needs).toContainEqual({ kind: 'guest', key: 'ines' });
    expect(answeredOf(again, 'ines')).toBe(false);
    expect(badgeOf(again)?.waiting).toBe(3);

    const answeredAgain = reduce(again, { type: 'answer', key: 'ines', text: 'Yes, beside you.' });
    expect(sectionsOf(answeredAgain).done[0]).toEqual({ kind: 'guest', key: 'ines' });
    expect(answeredAgain.wroteAgain?.ines?.text).toBe(ANSWERS.ines);
  });

  it('moves a guest to Done once answered even when the notice is refused', () => {
    const bouncing = startOf('noticeBouncing', false);
    const sent = reduce(bouncing, { type: 'answer', key: 'ines', text: 'Yes' });
    expect(sent.answers.ines?.refused).toBeDefined();
    expect(answeredOf(sent, 'ines')).toBe(true);
    expect(sectionsOf(sent).done[0]).toEqual({ kind: 'guest', key: 'ines' });
    expect(sectionsOf(sent).needs).not.toContainEqual({ kind: 'guest', key: 'ines' });
    expect(badgeOf(sent)?.waiting).toBe((badgeOf(bouncing)?.waiting ?? 0) - 1);
  });

  it('moves a guest to Done and back with Mark as done and Mark as waiting', () => {
    const marked = reduce(startOf('conversation', false), { type: 'markDone', key: 'ines' });
    expect(sectionsOf(marked).done[0]).toEqual({ kind: 'guest', key: 'ines' });

    const waiting = reduce(marked, { type: 'markWaiting', key: 'ines' });
    expect(sectionsOf(waiting).needs[0]).toEqual({ kind: 'guest', key: 'ines' });

    const done = run(
      startOf('conversation', false),
      { type: 'answer', key: 'ines', text: 'Yes' },
      { type: 'markDone', key: 'ines' },
    );
    expect(done.doneAt.ines).toBe('09:41');
    expect(done.answers.ines).toEqual({
      text: 'Yes',
      time: '09:41',
      seen: null,
      by: 'email',
      notice: 'told',
    });
  });

  it('hides the badge while loading and the first time', () => {
    expect(badgeOf(startOf('loading', false))).toBeNull();
    expect(badgeOf(startOf('first', false))).toBeNull();
  });
});

describe('the To groups', () => {
  it('are the app’s three, with pm’s Hasn’t replied, and their counts', () => {
    expect(TO_ORDER.map((to) => TO_WORD[to])).toEqual(['All guests', 'Coming', 'Hasn’t replied']);
    expect(TO_ORDER.map((to) => toChip(to))).toEqual([
      'All guests · 142',
      'Coming · 96',
      'Hasn’t replied · 25',
    ]);
  });

  it('open, choose, and close, and the check follows the choice', () => {
    const picked = run(
      startOf('write', false),
      { type: 'picking', open: true },
      { type: 'chooseTo', to: 'all' },
    );

    expect(picked.picking).toBe(false);
    expect(picked.draft?.to).toBe('all');
    expect(checkOf(picked.draft ?? blankDraft()).count).toBe(TO_FIGURES.all.count);
  });

  it('start a new message at All guests, with email and SMS ticked', () => {
    const m = reduce(startOf('inUse', false), { type: 'newMessage' });

    expect(m.draft).toMatchObject({ to: 'all', channels: { email: true, sms: true, wa: false } });
    expect(draftLine(m.draft ?? blankDraft())).toBe('To All guests · not sent yet');
  });
});

describe('the check', () => {
  it('says what the boards draw for Coming', () => {
    expect(checkOf(sampleDraft())).toEqual({
      count: 96,
      told: [
        { key: 'email', count: 92 },
        { key: 'sms', count: 31 },
      ],
      cantTell: 2,
      smsOff: 0,
      names: [
        'Tomás Ferreira · Address is bouncing · No phone number',
        'Joaquín Ruiz · No email address · No phone number',
      ],
      seeAll: false,
      credits: 31,
      after: '1,469',
      whatsApp: false,
      smsReach: 'SMS reaches 31 of 96 · 65 have no mobile number',
    });
  });

  it('counts the channels ticked, and their credits', () => {
    const draft = run(startOf('write', false), { type: 'channel', key: 'sms' }).draft;
    const check = checkOf(draft ?? blankDraft());

    expect(check.told.map((told) => told.key)).toEqual(['email']);
    expect(check.credits).toBe(0);
  });

  it('opens only with words in the message, and Change it goes back', () => {
    const blank = reduce(startOf('inUse', false), { type: 'newMessage' });
    expect(reduce(blank, { type: 'send' }).draft?.step).toBe('write');

    const checking = run(blank, { type: 'body', text: 'Hello' }, { type: 'send' });
    expect(checking.draft?.step).toBe('check');
    expect(reduce(checking, { type: 'changeIt' }).draft?.step).toBe('write');
  });

  it('opens from the preview, which Edit leaves', () => {
    const previewing = reduce(startOf('write', false), { type: 'preview' });
    expect(previewing.draft?.step).toBe('preview');
    expect(reduce(previewing, { type: 'edit' }).draft?.step).toBe('write');
    expect(reduce(previewing, { type: 'send' }).draft?.step).toBe('check');
  });
});

describe('the ten seconds', () => {
  const ticks = (m: Messages, count: number) =>
    run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));

  it('count down from 10 on the message, then it sends', () => {
    const pressed = reduce(startOf('check', false), { type: 'confirm' });
    expect(pressed.draft).toMatchObject({ step: 'check', going: 'waiting' });
    const counting = ticks(pressed, ANSWER_SECONDS);
    expect(counting.draft).toMatchObject({ step: 'countdown', seconds: 10 });
    expect(draftLine(counting.draft ?? blankDraft())).toBe('Sending in 10…');

    const three = ticks(counting, 3);
    expect(three.draft?.seconds).toBe(7);
    expect(draftLine(three.draft ?? blankDraft())).toBe('Sending in 7…');

    const gone = ticks(counting, 10);
    expect(gone.draft).toMatchObject({ step: 'sending', seconds: 0 });
    expect(draftLine(gone.draft ?? blankDraft())).toBe('To Coming · Reached 38 of 96 so far');
    expect(ticks(gone, 2).draft?.step).toBe('sending');

    const sent = ticks(gone, 3);
    expect(sent.draft?.step).toBe('sent');
    expect(draftLine(sent.draft ?? blankDraft())).toBe('To Coming · Reached 94 of 96');
    expect(draftTitle(sent.draft ?? blankDraft())).toBe('Parking and the dress code');
  });

  it('hold a `?state=sending` link, which never left a countdown', () => {
    expect(ticks(startOf('sending', false), 5).draft?.step).toBe('sending');
  });

  it('are said at 10, 5 and 0 only', () => {
    const said = Array.from({ length: 11 }, (_, index) => spokenAt(10 - index, 96));

    expect(said.filter((words) => words != null)).toEqual([
      'Sending in 10…',
      'Sending in 5…',
      'Message queued. Sending to 96 people now.',
    ]);
  });

  it('cancel with the words back in the box, once Soirely answers the Cancel', () => {
    const asked = run(startOf('countdown', false), { type: 'tick' }, { type: 'cancelCountdown' });
    expect(asked.draft).toMatchObject({ step: 'countdown', seconds: 9, cancelled: false });

    const cancelled = ticks(asked, 2);

    expect(cancelled.draft).toMatchObject({ step: 'write', cancelled: true });
    expect(cancelled.draft?.body).toBe(sampleDraft().body);
    expect(ticks(cancelled, 3).draft?.step).toBe('write');
  });

  it('hold at 1 while a Cancel is on its way, never Sending…, and a second Cancel does nothing (sc-134137)', () => {
    const held = startOf('cancelHeld', false);
    expect(held.draft).toMatchObject({ step: 'countdown', seconds: 1 });
    expect(draftLine(held.draft ?? blankDraft())).toBe('Sending in 1…');

    const later = run(held, { type: 'tick' }, { type: 'cancelCountdown' });
    expect(later.draft).toMatchObject({ step: 'countdown', seconds: 1, answerIn: 1 });

    expect(ticks(later, 1).draft).toMatchObject({ step: 'write', cancelled: true });
  });

  it('keep a Send that failed after a Cancel under its own bubble, the box as it is (sc-134137)', () => {
    const failed = startOf('cancelThenSendFailed', false);
    expect(failed.draft).toMatchObject({ step: 'write', body: GATES, cancelled: true });
    expect(failed.thread?.earlier[1]).toMatchObject({
      step: 'failed',
      body: FOLLOW_UP,
      notSent: { why: 'offline' },
    });

    const pressed = run(failed, { type: 'retryEarlier', index: 1 });
    expect(pressed.thread?.earlier[1]).toMatchObject({
      step: 'failed',
      notSent: { why: 'offline', waiting: true },
    });
    const retried = run(pressed, { type: 'answeredEarlier', index: 1 });
    expect(retried.thread?.earlier[1]).toMatchObject({ step: 'countdown', seconds: 10 });
    expect(retried.thread?.earlier[1]?.notSent).toBeUndefined();
    expect(retried.draft?.body).toBe(GATES);

    const asked = run(ticks(retried, 2), { type: 'cancelEarlier', index: 1 });
    const back = ticks(asked, 2);
    expect(back.thread?.earlier).toHaveLength(1);
    expect(back.draft).toMatchObject({ body: `${FOLLOW_UP}\n\n${GATES}`, cancelled: true });
  });

  it('take a failed Schedule’s Try again for its own time, the box as it is (sc-134137)', () => {
    const failed = startOf('cancelThenScheduleFailed', false);
    expect(failed.thread?.earlier[1]?.notSent).toEqual({ why: 'refused', at: NOT_SCHEDULED_AT });

    const pressed = run(failed, { type: 'retryEarlier', index: 1 });
    expect(pressed.thread?.earlier).toHaveLength(2);
    expect(pressed.thread?.earlier[1]?.notSent?.waiting).toBe(true);
    const retried = run(pressed, { type: 'answeredEarlier', index: 1 });
    expect(retried.thread?.earlier).toHaveLength(1);
    expect(retried.draft).toMatchObject({ body: GATES, cancelled: true });
    const scheduled = ownThreads(retried).find((one) => one.draft.body === FOLLOW_UP);
    expect(scheduled?.draft).toMatchObject({ step: 'scheduled', at: NOT_SCHEDULED_AT });
    expect(sectionsOf(retried).scheduled).toContainEqual({ kind: 'draft', id: scheduled?.id });
  });

  it('leave a box already on its way alone when an earlier Cancel comes back, the words in a new follow-up (sc-134137)', () => {
    const failed = startOf('cancelThenSendFailed', false);
    const retried = run(run(failed, { type: 'retryEarlier', index: 1 }), {
      type: 'answeredEarlier',
      index: 1,
    });
    const gatesGoing: Messages = {
      ...retried,
      draft:
        retried.draft == null
          ? null
          : { ...retried.draft, step: 'countdown', seconds: 9, cancelled: false },
    };
    const asked = run(gatesGoing, { type: 'cancelEarlier', index: 1 });
    const back = ticks(asked, 2);

    expect(back.thread?.earlier.at(-1)).toMatchObject({ body: GATES, step: 'countdown' });
    expect(back.thread?.earlier.at(-1)?.cancelled).not.toBe(true);
    expect(back.draft).toMatchObject({ step: 'write', body: FOLLOW_UP, cancelled: true });
  });

  it('give an earlier Cancel answered while its conversation was closed back on opening it (#173039)', () => {
    const retried = run(startOf('cancelThenSendFailed', false), { type: 'retryEarlier', index: 1 });
    const counting = run(retried, { type: 'answeredEarlier', index: 1 });
    const here = counting.thread?.id ?? '';
    const cancelled = run(counting, { type: 'cancelEarlier', index: 1 });
    const other = ownThreads(cancelled).find((one) => one.id !== here)?.id ?? '';
    const away = ticks(run(cancelled, { type: 'openThread', id: other }), 3);
    const back = run(away, { type: 'openThread', id: here });

    expect(back.thread?.earlier.some((one) => one.cancelled === true)).toBe(false);
    expect(back.draft).toMatchObject({
      step: 'write',
      body: `${FOLLOW_UP}\n\n${GATES}`,
      cancelled: true,
    });
  });

  it('merge an earlier Cancel into a box at Preview, as into one being written (#172889)', () => {
    const retried = run(startOf('cancelThenSendFailed', false), { type: 'retryEarlier', index: 1 });
    const counting = run(retried, { type: 'answeredEarlier', index: 1 });
    const previewing = run(counting, { type: 'cancelEarlier', index: 1 }, { type: 'preview' });
    expect(previewing.draft?.step).toBe('preview');
    const back = ticks(previewing, 2);

    expect(back.thread?.earlier).toHaveLength(1);
    expect(back.draft).toMatchObject({
      step: 'write',
      body: `${FOLLOW_UP}\n\n${GATES}`,
      cancelled: true,
    });
  });

  it('keep a box scheduled from its check in its own Scheduled row when an earlier Cancel comes back (#172889)', () => {
    const retried = run(startOf('cancelThenSendFailed', false), { type: 'retryEarlier', index: 1 });
    const counting = run(retried, { type: 'answeredEarlier', index: 1 });
    const scheduled = run(
      counting,
      { type: 'cancelEarlier', index: 1 },
      { type: 'send' },
      { type: 'schedule', at: NOT_SCHEDULED_AT },
    );
    expect(scheduled.draft).toMatchObject({ step: 'scheduled', body: GATES });
    const back = ticks(scheduled, 2);

    expect(back.thread?.earlier).toHaveLength(1);
    expect(back.thread?.earlier.some((one) => one.body === GATES)).toBe(false);
    expect(back.draft).toMatchObject({ step: 'write', body: FOLLOW_UP, cancelled: true });
    const gates = ownThreads(back).find((one) => one.draft.body === GATES);
    expect(gates?.draft).toMatchObject({ step: 'scheduled', at: NOT_SCHEDULED_AT });
    expect(sectionsOf(back).scheduled).toContainEqual({ kind: 'draft', id: gates?.id });
  });

  it('bring the line back when a Try again fails too, for its own reason (#172702)', () => {
    const send = startOf('cancelThenSendFailedAgain', false);
    const once = run(run(send, { type: 'retryEarlier', index: 1 }), {
      type: 'answeredEarlier',
      index: 1,
    });
    expect(once.thread?.earlier[1]).toMatchObject({ step: 'failed', notSent: { why: 'refused' } });
    expect(once.thread?.earlier[1]?.notSent?.waiting).toBeUndefined();
    const twice = run(run(once, { type: 'retryEarlier', index: 1 }), {
      type: 'answeredEarlier',
      index: 1,
    });
    expect(twice.thread?.earlier[1]).toMatchObject({ step: 'countdown' });

    const schedule = startOf('cancelThenScheduleFailedAgain', false);
    const again = run(run(schedule, { type: 'retryEarlier', index: 1 }), {
      type: 'answeredEarlier',
      index: 1,
    });
    expect(again.thread?.earlier[1]?.notSent).toEqual({ why: 'offline', at: NOT_SCHEDULED_AT });
    expect(again.draft?.body).toBe(GATES);
  });

  it('keep a New that failed elsewhere in its own row and check, the box here untouched (#172706)', () => {
    const m = startOf('cancelThenNewFailed', false);
    expect(m.draft).toMatchObject({ body: GATES, cancelled: true });
    expect(m.kept[0]?.draft).toMatchObject({ step: 'check', going: 'offline' });
    expect(ownThreads(m).map((one) => one.id)).toContain('new-2');
  });

  it('grey the check while Soirely answers, then count from 10 (sc-134137)', () => {
    const waiting = startOf('checkWaiting', false);
    expect(reduce(waiting, { type: 'changeIt' }).draft?.step).toBe('check');
    expect(ticks(waiting, 1).draft).toMatchObject({ step: 'check', going: 'waiting' });
    expect(ticks(waiting, 2).draft).toMatchObject({ step: 'countdown', seconds: 10 });
    expect(ticks(waiting, 2).draft?.going).toBeUndefined();
  });

  it('hold the subject and message while Soirely answers (sc-134695)', () => {
    const waiting = startOf('checkWaiting', false);
    const typed = reduce(reduce(waiting, { type: 'subject', text: 'Other' }), {
      type: 'body',
      text: 'Other words',
    });
    expect(typed.draft).toEqual(waiting.draft);

    const failed = startOf('checkOffline', false);
    expect(reduce(failed, { type: 'body', text: 'Other words' }).draft?.body).toBe('Other words');
  });

  it.each(['checkOffline', 'checkRefused'] as const)(
    'keep the check on %s with no countdown; Send again waits for the answer',
    (state) => {
      const failed = startOf(state, false);
      expect(ticks(failed, 3).draft?.step).toBe('check');

      const again = reduce(failed, { type: 'confirm' });
      expect(again.draft).toMatchObject({ step: 'check', going: 'waiting' });
      expect(ticks(again, 2).draft).toMatchObject({ step: 'countdown', seconds: 10 });
    },
  );

  it('keep the ticks as they were while Soirely answers', () => {
    const pressed = reduce(startOf('check', false), { type: 'confirm' });
    const channels = pressed.draft?.channels;
    expect(reduce(pressed, { type: 'channel', key: 'sms' }).draft?.channels).toEqual(channels);
    expect(reduce(pressed, { type: 'channel', key: 'email' }).draft?.channels).toEqual(channels);
  });

  it.each(['checkOffline', 'checkRefused'] as const)(
    'drop the not-sent line from %s once the check closes',
    (state) => {
      const changed = reduce(startOf(state, false), { type: 'changeIt' });
      expect(changed.draft?.step).toBe('write');
      expect(changed.draft?.going).toBeUndefined();
      expect(reduce(changed, { type: 'send' }).draft).toMatchObject({ step: 'check' });
      expect(reduce(changed, { type: 'send' }).draft?.going).toBeUndefined();
    },
  );

  it('try again after a failed send', () => {
    const failed = startOf('failed', false);
    expect(draftLine(failed.draft ?? blankDraft())).toBe('Nothing was sent');
    const again = reduce(failed, { type: 'retry' });
    expect(again.draft?.step).toBe('sending');
    expect(ticks(again, 3).draft?.step).toBe('sent');
  });

  it('reach every guest who can be told', () => {
    for (const to of TO_ORDER) {
      const result = resultOf({ ...sampleDraft(), to });
      expect(result.reached).toBe(TO_FIGURES[to].count - TO_FIGURES[to].cantTell);
    }
  });
});

describe('the rest of the flow', () => {
  it('goes from Who it reached back to its message, and the fix saves', () => {
    const fixing = startOf('fix', false);
    expect(reduce(fixing, { type: 'fixed', key: 'tomas', address: 'a@b.co' })).toMatchObject({
      fixing: false,
      told: 'Saved',
      fixed: { tomas: 'a@b.co' },
    });
    expect(reduce(fixing, { type: 'back' }).open).toEqual({ kind: 'many', key: 'parking' });
  });

  it('holds the banner after Not now, until Tell them or Dismiss', () => {
    const later = reduce(startOf('tell', false), { type: 'notNow' });
    expect(later).toMatchObject({ telling: false, untold: true });
    expect(reduce(later, { type: 'dismissUntold' }).untold).toBe(false);
    expect(run(later, { type: 'telling', open: true }, { type: 'tellSent' }).untold).toBe(false);
  });

  it('draws a token as a chip, and fills it in on the guest’s page', () => {
    expect(piecesOf(`${tokenText('Greeting')}, hello`)).toEqual([
      { token: true, text: 'Greeting' },
      { token: false, text: ', hello' },
    ]);
    expect(filledAs(`${tokenText('Greeting')}, hello`, PREVIEW_PEOPLE.kwame)).toBe(
      'Kwame Mensah, hello',
    );
  });

  it('keeps braces the host types as text, in the field and on the page', () => {
    expect(piecesOf('{Greeting}, hello')).toEqual([{ token: false, text: '{Greeting}, hello' }]);
    expect(filledAs('{Greeting}, hello', PREVIEW_PEOPLE.kwame)).toBe('{Greeting}, hello');
  });
});

describe('a token in the app’s field is one unit (pm, 7 Nov)', () => {
  const greeting = tokenText('Greeting');
  const was = `Hi ${greeting}, see you`;
  const after = 3 + greeting.length;

  it('takes the whole token with one Backspace after it', () => {
    const next = was.slice(0, after - 1) + was.slice(after);
    expect(keepWhole(was, next)).toEqual({ text: 'Hi , see you', caret: 3 });
  });

  it('takes the whole token with one Delete before it', () => {
    const next = was.slice(0, 3) + was.slice(4);
    expect(keepWhole(was, next)).toEqual({ text: 'Hi , see you', caret: 3 });
  });

  it('puts a key typed inside the token after it', () => {
    const next = `${was.slice(0, 6)}x${was.slice(6)}`;
    expect(keepWhole(was, next)).toEqual({ text: `Hi ${greeting}x, see you`, caret: after + 1 });
  });

  it('leaves an edit outside the token as typed', () => {
    expect(keepWhole(was, `${was}!`)).toEqual({ text: `${was}!`, caret: was.length + 1 });
    expect(keepWhole(was, was.replace('Hi', 'Hello')).text).toBe(was.replace('Hi', 'Hello'));
  });

  it('takes a selection that reaches into a token, and the token with it', () => {
    const next = `Hi${was.slice(5)}`;
    expect(keepWhole(was, next).text).toBe('Hi, see you');
  });

  it('takes the token before the caret with Backspace between two, and the one after with Delete', () => {
    const event = tokenText('Event');
    const pair = `${greeting}${event}`;
    const next = pair.slice(0, greeting.length - 1) + pair.slice(greeting.length);

    expect(keepWhole(pair, next, true)).toEqual({ text: event, caret: 0 });
    expect(keepWhole(pair, next)).toEqual({ text: greeting, caret: greeting.length });
  });

  it('never leaves the caret inside a token', () => {
    expect(outsideToken(was, 5)).toBe(3);
    expect(outsideToken(was, after - 2)).toBe(after);
    expect(outsideToken(was, after)).toBe(after);
    expect(outsideToken(was, 1)).toBe(1);
  });
});

describe('the demo home', () => {
  it('links every state into the wedding’s Messages', () => {
    expect(MESSAGES_BOARDS.map((board) => board.state)).toEqual([...MESSAGES_STATES]);
    expect(MESSAGES_BOARDS[0]?.href).toBe('/demo/events/evt-wed-4?area=messages&state=first');
    expect(new Set(MESSAGES_BOARDS.map((board) => board.title)).size).toBe(MESSAGES_STATES.length);
  });
});

describe('a message’s name', () => {
  it('is its Subject, or with none its first line', () => {
    const plain = { ...sampleDraft('sent'), subject: '', body: 'Bring a coat.\nIt will be cold.' };

    expect(messageName(sampleDraft('sent'))).toBe('Parking and the dress code');
    expect(messageName(plain)).toBe('Bring a coat.');
    expect(draftTitle(plain)).toBe('Bring a coat.');
    expect(draftTitle({ ...plain, step: 'write' })).toBe('New message');
  });
});

describe('Write a follow-up', () => {
  const ticks = (m: Messages, count: number) =>
    run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));

  it('keeps the sent message and writes the next one after it, to the same people', () => {
    const next = reduce(startOf('sent', false), { type: 'followUp', base: null });

    expect(next.thread?.earlier).toHaveLength(1);
    expect(next.thread?.earlier[0]?.subject).toBe('Parking and the dress code');
    expect(next.draft).toMatchObject({ step: 'write', to: 'coming', body: '' });
    expect(draftTitle(next.draft ?? blankDraft(), next.thread)).toBe('Parking and the dress code');
  });

  it('waits while the message counts down or is sent', () => {
    const counting = startOf('countdown', false);
    expect(reduce(counting, { type: 'followUp', base: null })).toBe(counting);
  });

  it('opens as the ten seconds end, while the message still sends', () => {
    const sending = ticks(startOf('countdown', false), COUNTDOWN_SECONDS);
    expect(sending.draft?.step).toBe('sending');

    const next = reduce(sending, { type: 'followUp', base: null });
    expect(next.thread?.earlier[0]?.step).toBe('sending');
    expect(next.draft).toMatchObject({ step: 'write', to: 'coming' });
    expect(ticks(next, 3).thread?.earlier[0]?.step).toBe('sent');
  });

  it('starts the row with Follow-up only while the follow-up counts down or sends', () => {
    const m = startOf('followUp', false);
    const line = (step: 'countdown' | 'sending' | 'sent') =>
      draftLine({ ...(m.draft ?? blankDraft()), step, seconds: 4 }, m.thread);

    expect(line('countdown')).toMatch(/^Follow-up · /);
    expect(line('sending')).toMatch(/^Follow-up · /);
    expect(line('sent')).toBe('To Coming · Reached 94 of 96');
  });

  it('follows up a sample message in its own conversation', () => {
    const parking = reduce(startOf('reached', false), { type: 'back' });
    const next = reduce(parking, { type: 'followUp', base: 'parking' });

    expect(next.thread).toMatchObject({ base: 'parking', earlier: [] });
    expect(next.draft).toMatchObject({ step: 'write', to: 'all' });
  });

  it('keeps a sent conversation when a new message starts, and drops the blank New on opening it again', () => {
    const sent = startOf('sent', false);
    const fresh = reduce(sent, { type: 'newMessage' });

    expect(fresh.kept.map((kept) => kept.id)).toEqual(['new-1', 'sched']);
    expect(fresh.thread?.id).toBe('new-2');
    expect(fresh.draft?.step).toBe('write');

    const back = reduce(fresh, { type: 'openThread', id: 'new-1' });
    expect(back.thread?.id).toBe('new-1');
    expect(back.draft?.step).toBe('sent');
    expect(back.kept.map((kept) => kept.id)).toEqual(['sched']);
  });

  it('opens the message still on its way rather than a new one', () => {
    const counting = startOf('countdown', false);
    expect(reduce(counting, { type: 'newMessage' }).thread?.id).toBe('new-1');
  });

  it('lets a kept message finish sending', () => {
    const confirmed = reduce(startOf('check', false), { type: 'confirm' });
    const counted = ticks(confirmed, ANSWER_SECONDS + 10);
    const parked = reduce(counted, { type: 'open', open: { kind: 'many', key: 'parking' } });
    const followed = reduce(parked, { type: 'followUp', base: 'parking' });

    expect(followed.kept[0]?.draft.step).toBe('sending');
    expect(ticks(followed, 3).kept[0]?.draft.step).toBe('sent');
  });
});

describe('Who it reached', () => {
  it('names all eleven not reached, grouped as sc-3966 counts them', () => {
    expect(NOT_REACHED).toHaveLength(11);
    expect(PARKING_GROUPS.map((group) => [group.word, group.people.map((p) => p.name)])).toEqual([
      ['Bounced', ['Tomás Ferreira', 'Yuki Tanaka', 'Oluwaseun Adebayo']],
      ['Not confirmed', ['Amaka Eze', 'Priyanka Nair']],
      [
        'Opted out',
        ['Sophie Laurent', 'Lars Johansson', 'Fatima Zahra El Idrissi', 'Diego Herrera'],
      ],
      ['No email or phone', ['Joaquín Ruiz', 'Mei Lin Chen']],
    ]);
  });

  it('after a fix waits for Send again, then counts the person in progress', () => {
    const fixed = startOf('fixed', false);
    expect(fixed.fixed.tomas).toBe('tomas.ferreira@gmail.com');

    const again = reduce(fixed, { type: 'sendAgain', key: 'tomas' });
    expect(again).toMatchObject({ again: { 'parking.tomas': '09:44' }, said: 'parking.tomas' });
    expect(startOf('sentAgain', false)).toMatchObject({
      again: { 'parking.tomas': '09:44' },
      said: 'parking.tomas',
    });
  });

  it('opens for an invitation and for a message just sent, and goes back to each', () => {
    const invite = startOf('invitedReached', false);
    expect(invite.open).toEqual({ kind: 'reached', of: 'invite' });
    expect(reduce(invite, { type: 'back' }).open).toEqual({ kind: 'many', key: 'invite' });

    const sending = startOf('sentReached', false);
    expect(sending.draft?.step).toBe('sending');
    expect(reduce(sending, { type: 'back' }).open).toEqual({ kind: 'draft' });
  });
});

describe('a sender Soirely could not match', () => {
  it('is not matched, with the picker, until a guest is chosen', () => {
    expect(startOf('notMatched', false).open).toEqual({ kind: 'guest', key: 'unknown' });
    expect(startOf('matchPicker', false).matching).toBe(true);

    const matched = reduce(startOf('matchPicker', false), {
      type: 'match',
      name: 'Camille Dubois',
    });
    expect(matched).toMatchObject({ matched: 'Camille Dubois', matching: false });
    expect(badgeOf(matched)).toEqual({ waiting: 4, notMatched: 0, total: 4 });
    expect(startOf('matched', false).matched).toBe('Camille Dubois');
  });
});

describe('a scheduled message', () => {
  it('is in Scheduled, and its Edit saves and keeps its time', () => {
    const shown = startOf('scheduled', false);
    expect(shown.draft).toMatchObject({
      step: 'scheduled',
      at: { date: '2026-11-05', time: '09:00' },
    });

    const editing = reduce(shown, { type: 'editScheduled' });
    expect(editing.draft).toMatchObject({
      step: 'write',
      was: { subject: 'On the day: where to find us' },
    });
    expect(startOf('scheduledEdit', false).draft?.was).not.toBeNull();

    const saved = run(editing, { type: 'body', text: 'New words' }, { type: 'saveScheduled' });
    expect(saved.draft).toMatchObject({ step: 'scheduled', was: null, body: 'New words' });
    expect(sectionsOf(saved).scheduled.map(nameOf)).toEqual(['sched']);
  });

  it('previews an edit of a scheduled message, goes back to it, and saves from the preview', () => {
    const editing = run(startOf('scheduledEdit', false), { type: 'body', text: 'New words' });
    const previewed = reduce(editing, { type: 'preview' });
    expect(previewed.draft).toMatchObject({ step: 'preview', body: 'New words' });
    expect(previewed.draft?.was).not.toBeNull();

    expect(reduce(previewed, { type: 'edit' }).draft).toMatchObject({ step: 'write' });
    expect(reduce(previewed, { type: 'edit' }).draft?.was).not.toBeNull();

    const saved = reduce(previewed, { type: 'saveScheduled' });
    expect(saved.draft).toMatchObject({ step: 'scheduled', was: null, body: 'New words' });
  });

  it('sends now through the check and the ten seconds, or keeps its time', () => {
    const now = reduce(startOf('scheduled', false), { type: 'sendNow' });
    expect(now.draft?.step).toBe('check');
    expect(startOf('sendNow', false).draft?.step).toBe('check');
    expect(reduce(now, { type: 'keepScheduled' }).draft?.step).toBe('scheduled');

    const going = run(now, { type: 'confirm' }, { type: 'tick' }, { type: 'tick' });
    expect(going.draft).toMatchObject({ step: 'countdown', at: null });
    expect(sectionsOf(going).top.map(nameOf)).toEqual(['sched']);
  });

  it('asks before Cancel…, and once cancelled sits in Done', () => {
    const asking = startOf('cancelAsk', false);
    expect(asking.draft?.asking).toBe(true);
    expect(reduce(asking, { type: 'askCancel', open: false }).draft?.asking).toBe(false);

    const cancelled = reduce(asking, { type: 'cancelScheduled' });
    expect(cancelled.draft).toMatchObject({ step: 'cancelled', cancelledAt: '09:46' });
    expect(sectionsOf(cancelled).done.map(nameOf)[0]).toBe('sched');
    expect(draftLine(cancelled.draft ?? blankDraft())).toBe('Cancelled by Folake Adeyemi at 09:46');
    expect(startOf('scheduledCancelled', false).draft?.step).toBe('cancelled');
  });

  it('is made by Later… with a time 5 minutes ahead and before the end', () => {
    const later = startOf('later', false);
    expect(later.when).toBe(true);
    expect(laterRefused({ date: '2026-11-03', time: '09:43' })).toBe(true);
    expect(laterRefused({ date: '2026-11-07', time: '15:00' })).toBe(true);
    expect(laterRefused({ date: '2026-11-05', time: '09:00' })).toBe(false);

    const scheduled = reduce(later, {
      type: 'schedule',
      at: { date: '2026-11-05', time: '09:00' },
    });
    expect(scheduled).toMatchObject({ when: false, draft: { step: 'scheduled' } });
    expect(sectionsOf(scheduled).scheduled.map(nameOf)).toContain('new-1');
  });
});

describe('the check, three more ways', () => {
  it('counts All guests and Hasn’t replied as the boards do', () => {
    const all = checkOf(startOf('checkAll', false).draft ?? blankDraft());
    expect(all).toMatchObject({
      count: 142,
      cantTell: 9,
      credits: 39,
      after: '1,461',
      seeAll: true,
    });
    expect(all.told).toEqual([
      { key: 'email', count: 124 },
      { key: 'sms', count: 39 },
    ]);

    const notReplied = checkOf(startOf('checkNotReplied', false).draft ?? blankDraft());
    expect(notReplied).toMatchObject({ count: 25, cantTell: 1, credits: 9, after: '1,491' });
    expect(notReplied.names).toEqual(['Mei Lin Chen · No email address · No phone number']);
  });

  it('follows SMS unticked in the card at once', () => {
    const off = checkOf(startOf('checkChannels', false).draft ?? blankDraft());
    expect(off).toMatchObject({ cantTell: 4, smsOff: 2, credits: 0, seeAll: true });
    expect(off.told).toEqual([{ key: 'email', count: 92 }]);
  });

  it('with nothing ticked still sends to 96, with no counts, no can’t-be-told list and no credits', () => {
    const none = checkOf(startOf('checkNoTicks', false).draft ?? blankDraft());
    expect(none).toMatchObject({ count: 96, cantTell: 0, smsOff: 0, credits: 0, seeAll: false });
    expect(none.told).toEqual([]);
    expect(none.names).toEqual([]);
    expect(none.smsReach).toBeUndefined();
    expect(none.reach).toBeUndefined();
  });
});

describe('pm’s three calls, as states', () => {
  it('names a message with no Subject by its first line', () => {
    const m = startOf('noSubject', false);
    expect(draftTitle(m.draft ?? blankDraft(), m.thread)).toBe(
      'Greeting, a few things before Thursday. Parking is on Wrenfield Mews, and the dress code is formal. If anything changes for you, answer here.',
    );
  });

  it('keeps the first message above its follow-up', () => {
    const m = startOf('followUp', false);
    expect(m.thread?.earlier).toHaveLength(1);
    expect(m.draft).toMatchObject({ step: 'sending', soFar: 20, time: '10:05' });
    expect(draftLine(m.draft ?? blankDraft(), m.thread)).toBe(
      'Follow-up · To Coming · Reached 20 of 96 so far',
    );
  });

  it('offers Tell guests for a new place, with the address line', () => {
    expect(startOf('tellPlace', false)).toMatchObject({
      telling: true,
      change: {
        lines: ['The venue is now Larkspur Hall (was The Ashcombe Rooms).'],
        what: ['New venue'],
        address: true,
      },
    });
  });
});

describe('Tell guests after a change', () => {
  const wedding = sampleEvent('evt-wed-4');
  if (wedding == null) throw new Error('The sample has the wedding.');

  it('offers the start time when it moves', () => {
    expect(tellChange(wedding, { ...wedding, startsAt: '2026-11-05T17:30:00Z' }, 'en-US')).toEqual({
      lines: ['The start time is now 17:30 (was 18:00).'],
      what: ['New start time'],
      address: false,
    });
  });

  it('offers the dates when they move, and the venue when it changes', () => {
    const moved = {
      ...wedding,
      startsAt: '2026-11-06T18:00:00Z',
      endsAt: '2026-11-08T15:00:00Z',
      venue: { name: 'Larkspur Hall', address: '3 Tallow Yard', place: 'Larkspur Hall, London' },
    };
    const change = tellChange(wedding, moved, 'en-US');

    expect(change.what).toEqual(['New date', 'New venue']);
    expect(change.lines[0]).toMatch(/^The dates are now .+ \(was .+\)\.$/u);
    expect(change.lines[1]).toBe('The venue is now Larkspur Hall (was The Ashcombe Rooms).');
  });

  it('offers nothing for an end moved within its last day, a draft, or no change', () => {
    expect(
      tellChange(wedding, { ...wedding, endsAt: '2026-11-07T16:00:00Z' }, 'en-US').lines,
    ).toEqual([]);
    expect(
      tellChange(
        wedding,
        { ...wedding, status: 'draft', startsAt: '2026-11-05T17:30:00Z' },
        'en-US',
      ).lines,
    ).toEqual([]);
    expect(tellChange(wedding, wedding, 'en-US').lines).toEqual([]);
  });
});

describe('the sample’s days and channels', () => {
  it('follow the reader’s locale', () => {
    expect(dayWords('2026-11-02', 'en-US')).toBe('Mon, Nov 2');
    expect(dayWords('2026-11-02', 'en-GB')).toBe('Mon 2 Nov');
    expect(channelsWords(['email', 'sms'], 'en-US')).toBe('Email and SMS');
    expect(channelsWords(['email', 'sms', 'wa'], 'en-US')).toBe('Email, SMS and WhatsApp');
  });

  it('give a row the time today, the weekday this week, else the month and day', () => {
    expect(rowDay('2026-11-03', '08:12', 'en-US')).toBe('08:12');
    expect(rowDay('2026-11-02', '', 'en-US')).toBe('Mon');
    expect(rowDay('2026-10-31', '', 'en-US')).toBe('Sat');
    expect(rowDay('2026-10-12', '', 'en-US')).toBe('Oct 12');
  });

  it('say a reply that has just arrived in the locale’s own word', () => {
    expect(justNow('en-US')).toBe('now');
    expect(justNow('pt-PT')).toBe('agora');
  });
});

describe('the notice’s cost, before Send (pm on bm’s #31518)', () => {
  it('says what an SMS or WhatsApp notice costs and the credits after it, and nothing for email', () => {
    expect(noticeCost('wa', 4, 1500)).toEqual({
      channel: 'wa',
      credits: 4,
      after: 1496,
      waits: false,
    });
    expect(noticeCost('sms', 9, 1500)).toMatchObject({ after: 1491, waits: false });
    expect(noticeCost('email', 0, 1500)).toBeNull();
    expect(noticeCost('wa', 4, 2)).toMatchObject({ waits: true });
    expect(noticeCost('wa', 4, 4)).toMatchObject({ waits: false, after: 0 });
  });

  it('shows Lucía’s WhatsApp notice at Spain’s 4 utility credits, and Kwame’s text at the UK’s 9', () => {
    expect(noticeCostOf(startOf('noticeCost', false), 'lucia')).toMatchObject({
      channel: 'wa',
      credits: 4,
      after: 1496,
    });
    expect(noticeCostOf(startOf('channelReply', false), 'kwame')).toMatchObject({
      channel: 'sms',
      credits: 9,
    });
    expect(noticeCostOf(startOf('conversation', false), 'ines')).toBeNull();
  });

  it('waits with too few credits, offering email but not a text the credits can’t cover either', () => {
    const m = startOf('noticeWaits', false);
    expect(m.open).toEqual({ kind: 'guest', key: 'lucia' });
    expect(noticeCostOf(m, 'lucia')?.waits).toBe(true);
    expect(tellNowBy(m, 'lucia')).toEqual(['email']);
    expect(tellNowBy(startOf('noticeCost', false), 'lucia')).toEqual(['email', 'sms']);
  });

  it('switches the notice to email when asked, with no cost, and the answer goes on the page at once', () => {
    let m = reduce(startOf('noticeWaits', false), {
      type: 'tellBy',
      key: 'lucia',
      channel: 'email',
    });
    expect(tellingBy(m, 'lucia')).toBe('email');
    expect(noticeCostOf(m, 'lucia')).toBeNull();
    m = reduce(m, { type: 'answer', key: 'lucia', text: 'Yes.' });
    expect(m.answers.lucia).toMatchObject({ by: 'email', notice: 'told' });
    expect(m.balance).toBe(2);
  });

  it('holds a WhatsApp notice the credits can’t cover, and takes them when they can', () => {
    const held = reduce(startOf('noticeWaits', false), {
      type: 'answer',
      key: 'lucia',
      text: 'Yes.',
    });
    expect(held.answers.lucia).toMatchObject({ by: 'wa', notice: 'held', seen: null });
    expect(held.balance).toBe(2);
    const told = reduce(startOf('noticeCost', false), {
      type: 'answer',
      key: 'lucia',
      text: 'Yes.',
    });
    expect(told.answers.lucia).toMatchObject({ by: 'wa', notice: 'told' });
    expect(told.balance).toBe(1496);
  });

  it('opens the notice held 48 hours on Lucía, with her new question waiting', () => {
    const m = startOf('noticeNotSent', false);
    expect(m).toMatchObject({
      heldTooLong: true,
      balance: 2,
      open: { kind: 'guest', key: 'lucia' },
    });
    expect(m.done).not.toContain('lucia');
  });
});

describe('sc-32077’s four states', () => {
  it('keeps a choice that matches nobody, and Send opens no check', () => {
    const m = startOf('nobody', false);
    expect(m.draft?.to).toBe('coming');
    expect(toChip('coming', m.draft?.zero)).toBe('Coming · 0');
    expect(reduce(m, { type: 'send' }).draft?.step).toBe('write');
    const all = run(m, { type: 'chooseTo', to: 'all' }, { type: 'send' });
    expect(all.draft?.step).toBe('check');
  });

  it('counts the limits trimmed, and keeps text past them', () => {
    expect(lengthOf('  héllo  ')).toBe(5);
    expect(lengthOf(' 👍 ')).toBe(1);
    expect(overOf({ ...sampleDraft('write'), subject: '👍'.repeat(150) })).toEqual([]);
    expect(overOf({ ...sampleDraft('write'), subject: '👍'.repeat(151) })).toEqual(['subject']);
    const fine = { ...sampleDraft('write'), subject: `${'a'.repeat(150)}   ` };
    expect(overOf(fine)).toEqual([]);
    const long = reduce(
      { ...startOf('write', false), draft: { ...fine, subject: 'a'.repeat(151) } },
      { type: 'send' },
    );
    expect(long.draft).toMatchObject({ step: 'write', over: ['subject'] });
    expect(long.draft?.subject).toHaveLength(151);
    const shorter = reduce(long, { type: 'subject', text: 'a'.repeat(150) });
    expect(shorter.draft?.over).toEqual([]);
    expect(reduce(shorter, { type: 'send' }).draft?.step).toBe('check');
  });

  it('opens each limit’s state over its limit, with the field named', () => {
    const subject = startOf('longSubject', false).draft;
    const body = startOf('longMessage', false).draft;
    expect(subject == null ? 0 : lengthOf(subject.subject)).toBeGreaterThan(150);
    expect(subject?.over).toEqual(['subject']);
    expect(body == null ? 0 : lengthOf(body.body)).toBeGreaterThan(10_000);
    expect(body?.over).toEqual(['body']);
  });

  it('speaks French only in the title row’s states, live, a draft and long finished (sc-107762)', () => {
    expect(startOf('titleFr', true)).toMatchObject({ titleIn: 'fr', closed: null });
    expect(startOf('titleFrDraft', true)).toMatchObject({ titleIn: 'fr', closed: 'draft' });
    expect(startOf('titleFrEnded', true)).toMatchObject({ titleIn: 'fr', closed: 'ended' });
    expect(startOf('inUse', true).titleIn).toBe('en');
  });

  it('offers no send from an event that can’t send', () => {
    expect(startOf('closedDraft', false)).toMatchObject({ closed: 'draft', phase: 'first' });
    expect(startOf('closedDraft', false).titleIn).toBe('en');
    const ended = startOf('closedEnded', false);
    expect(ended.closed).toBe('ended');
    const tried = run(
      { ...ended, draft: sampleDraft('write'), open: { kind: 'draft' } },
      { type: 'send' },
    );
    expect(tried.draft?.step).toBe('write');
  });

  it('holds only a conversation a guest started on a draft: nothing was ever sent from it (sc-3976, 14 Dec point 4)', () => {
    const draft = startOf('closedDraftAnswer', false);
    expect(draft).toMatchObject({ closed: 'draft', phase: 'list' });
    expect(sectionsOf(draft)).toEqual({
      top: [],
      needs: [{ kind: 'guest', key: 'valentina' }],
      scheduled: [],
      done: [],
    });
    expect(badgeOf(draft)).toEqual({ waiting: 1, notMatched: 0, total: 1 });
    const done = run(draft, { type: 'markDone', key: 'valentina' });
    expect(sectionsOf(done).done).toEqual([{ kind: 'guest', key: 'valentina' }]);
  });

  it('refuses an answer on a draft: nothing on the page, no credits', () => {
    const draft = startOf('closedDraftAnswer', false);
    const tried = run(draft, { type: 'answer', key: 'valentina', text: 'Yes, at 17:00' });
    expect(tried.answers).toEqual({});
    expect(tried.balance).toBe(draft.balance);
  });

  it('refuses an answer on an event that can’t send: nothing on the page, no credits', () => {
    const ended = startOf('closedEnded', false);
    const tried = run(ended, { type: 'answer', key: 'lucia', text: 'See you there' });
    expect(tried.answers).toEqual({});
    expect(tried.balance).toBe(ended.balance);
    expect(noticeCostOf(ended, 'lucia')).toBeNull();
  });

  it('refuses Resend and Send again on an event that can’t send', () => {
    const ended = startOf('closedEnded', false);
    expect(run(ended, { type: 'resending', open: true }).resending).toBe(false);
    expect(run(ended, { type: 'sendAgain', key: 'tomas' }).again).toEqual({});
  });

  it('keeps no waiting scheduled message on an event that can’t send', () => {
    expect(startOf('closedEnded', false).kept).toEqual([]);
    expect(startOf('closedDraft', false).kept).toEqual([]);
  });

  it('still marks and matches on an event that can’t send: they send nothing', () => {
    const ended = startOf('closedEnded', false);
    const done = run(ended, { type: 'markDone', key: 'lucia' });
    expect(done.done).toContain('lucia');
    expect(run(done, { type: 'markWaiting', key: 'lucia' }).done).not.toContain('lucia');
    expect(run(ended, { type: 'match', name: 'Marie Dubois' }).matched).toBe('Marie Dubois');
  });

  it('reads without sending with messages.read alone, on a live, a Draft and a long-finished event', () => {
    expect(startOf('noManage', false)).toMatchObject({
      noManage: true,
      closed: null,
      phase: 'list',
    });
    expect(startOf('noManageDraft', false)).toMatchObject({
      noManage: true,
      closed: 'draft',
      phase: 'first',
      kept: [],
    });
    expect(startOf('noManageEnded', true)).toMatchObject({ noManage: true, closed: 'ended' });
    expect(startOf('noManage', false).reader).toBe('Kofi Mensah');
    expect(startOf('closedEnded', false).noManage).toBe(false);
  });

  it('opens no New message, follow-up, resend or answer for a member who only reads', () => {
    const m = startOf('noManage', true);
    expect(run(m, { type: 'newMessage' })).toEqual(m);
    expect(run(m, { type: 'followUp', base: 'parking' })).toEqual(m);
    expect(run(m, { type: 'resending', open: true }).resending).toBe(false);
    expect(run(m, { type: 'answer', key: 'lucia', text: 'See you there' }).answers).toEqual({});
    const writing = { ...m, draft: sampleDraft('write'), open: { kind: 'draft' } as const };
    expect(run(writing, { type: 'send' }).draft?.step).toBe('write');
  });

  it('leaves a scheduled message as it is for a member who only reads', () => {
    const scheduled = { ...startOf('scheduled', false), noManage: true };
    expect(run(scheduled, { type: 'sendNow' })).toEqual(scheduled);
    expect(run(scheduled, { type: 'editScheduled' })).toEqual(scheduled);
    expect(run(scheduled, { type: 'askCancel', open: true })).toEqual(scheduled);
    expect(run(scheduled, { type: 'cancelScheduled' })).toEqual(scheduled);
    const editing = { ...startOf('scheduledEdit', false), noManage: true };
    expect(run(editing, { type: 'saveScheduled' })).toEqual(editing);
  });

  it('refuses without messages.read: no count', () => {
    const m = startOf('forbidden', true);
    expect(m.forbidden).toBe(true);
    expect(badgeOf(m)).toBeNull();
  });

  it('opens nothing over the refusal, from the bell or anywhere', () => {
    const m = startOf('forbidden', false);
    const opened = reduce(m, { type: 'open', open: { kind: 'reached', of: 'parking' } });
    expect(opened.open).toBeNull();
  });
});

describe('the list that did not load (sc-3974)', () => {
  it('keeps nothing but Try again, which loads the list again', () => {
    const failed = startOf('notLoaded', false);
    expect(failed.notLoaded).toBe(true);
    expect(failed.phase).toBe('list');
    expect(reduce(failed, { type: 'loadAgain' }).notLoaded).toBe(false);
  });
});

describe('an automatic send (sc-3974, #108088)', () => {
  it('is its own row in Done, above the invitation, and never in Needs you', () => {
    const sections = sectionsOf(startOf('automaticSent', true));

    expect(sections.done.map(nameOf).slice(-2)).toEqual(['auto', 'invite']);
    expect(sections.needs.map(nameOf)).not.toContain('auto');
    expect(sectionsOf(startOf('inUse', true)).done.map(nameOf)).not.toContain('auto');
  });

  it('opens as its own record', () => {
    expect(startOf('automaticSentOpen', true).open).toEqual({ kind: 'many', key: 'auto' });
  });

  it('lists every guest it reached by name, with no count folded in (pm, 29 Nov, on #108146)', () => {
    const reached = AUTO_SENT.groups.at(-1);

    expect(reached?.word).toBe(W.reachedWord);
    expect(reached?.people).toHaveLength(AUTO_SENT.reached);
    const names = reached?.people.map((one) => one.name) ?? [];
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('opens by email and by SMS as its own state, each guest with a line per channel (sc-112821)', () => {
    const both = startOf('automaticSentBoth', true);

    expect(both.open).toEqual({ kind: 'many', key: 'auto' });
    expect(both.autoBoth).toBe(true);
    expect(startOf('automaticSentOpen', true).autoBoth).toBeUndefined();
    expect(autoSentLine(true)).toBe('Email and SMS · Reached 59 of 64');
    expect(autoSentHead(true)).toBe('Email and SMS · Thu, Oct 29, 10:00');
    expect(autoSentLine()).toBe('Email · Reached 58 of 61');
    const reached = AUTO_SENT_BOTH.groups.at(-1)?.people ?? [];
    expect(reached).toHaveLength(AUTO_SENT_BOTH.reached);
    const linesOf = (name: string) =>
      AUTO_SENT_BOTH.groups
        .flatMap((group) => group.people)
        .find((one) => one.name === name)
        ?.lines.map((line) => (line.reason == null ? line.word : `${line.word} · ${line.reason}`));
    expect(linesOf('Kwame Mensah')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Delivered · 10:01',
    ]);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Held: waiting for credits',
    ]);
    expect(linesOf('Pedro Santos')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Not sent: too late',
    ]);
    expect(linesOf('Camille Dubois')).toEqual([
      'Email · Delivered · 10:00',
      'SMS · Not sent: stopped after 24 hours',
    ]);
    expect(linesOf('Bruno Alves')?.[1]).toBe('SMS · Not sent · Stopped texts');
    expect(linesOf('Hana Sato')?.[1]).toBe('SMS · Waiting until 09:00, their time');
    expect(linesOf('Gabriel Mendes')).toEqual(['SMS · Delivered · 10:01']);
    expect(linesOf('Mei Lin Chen')).toEqual(['SMS · Not sent: too late']);
    expect(AUTO_SENT_BOTH.parts.reduce((sum, part) => sum + part.count, 0)).toBe(AUTO_SENT_BOTH.of);
    expect(AUTO_SENT_BOTH.parts.find((part) => part.word === 'Held')?.held).toBe(true);
  });

  it('words a held and a lapsed WhatsApp reminder with the existing lines, never the 24-hour one (sc-181859)', () => {
    const whatsApp = startOf('automaticSentWhatsApp', true);

    expect(whatsApp.open).toEqual({ kind: 'many', key: 'auto' });
    expect(whatsApp.autoBoth).toBe('whatsApp');
    expect(autoSentHead('whatsApp')).toBe('Email, SMS and WhatsApp · Thu 29 Oct, 10:00');
    const linesOf = (name: string) =>
      AUTO_SENT_WHATSAPP.groups
        .flatMap((group) => group.people)
        .find((one) => one.name === name)
        ?.lines.map((line) => (line.reason == null ? line.word : `${line.word} · ${line.reason}`));
    expect(linesOf('Ana Pereira')).toEqual(['WhatsApp · Held: waiting for credits']);
    expect(linesOf('Mei Lin Chen')).toEqual(['WhatsApp · Not sent: too late']);
    expect(linesOf('Lucía Ortega')).toEqual([
      'Email · Delivered · 10:00',
      'WhatsApp · Held: waiting for credits',
    ]);
    expect(linesOf('Pedro Santos')).toEqual([
      'Email · Delivered · 10:00',
      'WhatsApp · Not sent: too late',
    ]);
    expect(
      AUTO_SENT_WHATSAPP.groups
        .flatMap((group) => group.people)
        .flatMap((one) => one.lines)
        .some((line) => line.word === 'WhatsApp · Not sent: stopped after 24 hours'),
    ).toBe(false);
  });

  it('draws the automatic message’s quiet-hours text with the clock, not the half ring (lead, PR #7851)', () => {
    const waitingOf = (sent: Pick<typeof AUTO_SENT_BOTH, 'groups'>, name: string) =>
      sent.groups
        .flatMap((group) => group.people)
        .find((one) => one.name === name)
        ?.lines.find((line) => line.reason === 'Waiting until 09:00, their time');

    for (const sent of [AUTO_SENT_BOTH, AUTO_SENT_WHATSAPP]) {
      expect(sent.groups[0]?.word).toBe(W.inProgress);
      expect(waitingOf(sent, 'Valentina Restrepo')?.waits).toBe(true);
    }
    expect(waitingOf(AUTO_SENT_BOTH, 'Hana Sato')?.waits).toBe(true);
  });

  it('draws every held row with the pause bars its legend shows, on SMS and WhatsApp (qa3 #193178)', () => {
    const heldLines = [AUTO_SENT_BOTH, AUTO_SENT_WHATSAPP].flatMap((sent) =>
      sent.groups
        .flatMap((group) => group.people)
        .flatMap((one) => one.lines)
        .filter((line) => line.word.includes('Held')),
    );

    expect(heldLines).toHaveLength(4);
    expect(heldLines.every((line) => line.held === true)).toBe(true);
  });

  it('opens while its deliveries load, as its own state', () => {
    const loading = startOf('automaticSentLoading', true);

    expect(loading.open).toEqual({ kind: 'many', key: 'auto' });
    expect(loading.autoSentLoading).toBe(true);
    expect(startOf('automaticSentOpen', true).autoSentLoading).toBeUndefined();
  });
});

describe('The queued line, once the ten seconds end (sc-161763)', () => {
  const ticks = (m: Messages, count: number) =>
    run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));
  const lineOf = (m: Messages) => (m.draft == null ? null : queuedLine(m.draft, true));

  it('shows under a New message while it sends, and goes once it reads as sent', () => {
    const counting = startOf('countdown', false);
    expect(lineOf(counting)).toBeNull();

    const sending = ticks(counting, COUNTDOWN_SECONDS);
    expect(sending.draft?.step).toBe('sending');
    expect(lineOf(sending)).toBe(
      `Message queued. Sending to ${resultOf(sending.draft ?? blankDraft()).count} people now.`,
    );
    expect(lineOf(ticks(sending, 3))).toBeNull();
  });

  it('shows under a follow-up after a sent message, as on the web', () => {
    const m = startOf('followUp', false);
    expect(m.thread?.earlier[0]?.step).toBe('sent');
    expect(lineOf(m)).toBe('Message queued. Sending to 96 people now.');
    expect(queuedLine(m.thread?.earlier[0] ?? blankDraft(), false)).toBeNull();
  });

  it('is drawn under a follow-up as under a New message, the bubble deciding nothing by follow', () => {
    const kinds = (m: Messages) =>
      m.draft == null ? [] : linesUnder(m.draft, true).map((line) => line.kind);
    expect(kinds(startOf('followUp', false))).toEqual(['sending', 'queued']);
    expect(kinds(ticks(startOf('countdown', false), COUNTDOWN_SECONDS))).toEqual([
      'sending',
      'queued',
    ]);
  });

  it('sits above a not-cancelled line, as the Design section orders them', () => {
    const offline = startOf('notCancelledOffline', false);
    expect(offline.draft?.step).toBe('countdown');
    const atZero = ticks(offline, offline.draft?.seconds ?? 0);
    expect(atZero.draft?.step).toBe('sending');
    expect(linesUnder(atZero.draft ?? blankDraft(), true).map((line) => line.kind)).toEqual([
      'sending',
      'queued',
      'notCancelled',
    ]);
  });

  it('says one person in the singular', () => {
    expect(spokenAt(0, 1)).toBe('Message queued. Sending to 1 person now.');
  });

  it('is never there after a Cancel that stopped the message', () => {
    const asked = run(startOf('countdown', false), { type: 'tick' }, { type: 'cancelCountdown' });
    expect(lineOf(asked)).toBeNull();
    expect(lineOf(ticks(asked, COUNTDOWN_SECONDS))).toBeNull();
  });

  it('is not there on opening a conversation of sent messages', () => {
    expect(lineOf(startOf('sent', false))).toBeNull();
    expect(lineOf(startOf('reached', false))).toBeNull();
  });
});
