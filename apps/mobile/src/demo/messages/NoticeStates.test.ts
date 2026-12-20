import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type Messages,
  answeredOf,
  badgeOf,
  badgeShown,
  noticeCostOf,
  noticeCreditsOf,
  reduce,
  sectionsOf,
  startOf,
  tellNowBy,
  tellingBy,
} from './MessagesModel.ts';
import { EVENT, HOSTS, READER } from './MessagesSample.ts';
import { W, say } from './MessagesWords.ts';
import { answerBits, answerPreview, guestWhereWord } from './AnswerBits.ts';
import {
  CROWDED_WIDTH,
  LONGER_NAME,
  MEDIUM_NAME,
  NOTICE_STATES,
  addressesHidden,
  caseFor,
  latestSenderOf,
  matchFeedOf,
  matchWords,
  guestOf,
  headLineOf,
  languageOf,
  markOf,
  nameOf,
  noticeLineOf,
  noticeSmsOf,
  notSentWhy,
  openingSearch,
  quietLine,
  reasonOf,
  refusalOf,
  stillSeeded,
  tellsOfAnswer,
} from './NoticeStates.ts';
import { NW, sayNotice } from './NoticeWords.ts';
import { smsHead } from './Sms.ts';
import { stoppingOf } from './StopWriting.ts';

const opened = (m: Messages) => (m.open?.kind === 'guest' ? m.open.key : null);
const answered = (m: Messages, key: 'ines' | 'lucia' | 'kwame' | 'valentina') =>
  reduce(m, { type: 'answer', key, text: m.typed[key] ?? 'Yes.' });

describe('a guest’s conversation, its refusals and waits (sc-3976)', () => {
  it('opens each state on its guest, with the answer typed where the design has it', () => {
    expect(NOTICE_STATES.map((state) => opened(startOf(state, false)))).toEqual([
      'kwame',
      'lucia',
      'lucia',
      'kwame',
      'ines',
      'ines',
      'ines',
      'kwame',
      'lucia',
      'lucia',
      'valentina',
      'lucia',
      'lucia',
      'lucia',
      'lucia',
      'kwame',
      'unknown',
      'kwame',
      'kwame',
      'kwame',
      'kwame',
      'kwame',
      'kwame',
      'ines',
      'marta',
      'marta',
      'marta',
      'valentina',
      'marta',
      'valentina',
      'kwame',
      'marta',
      'marta',
      'marta',
    ]);
    expect(startOf('noticeNoConsent', false).typed.kwame).toBe(
      'Formal: suits and long dresses are welcome.',
    );
    expect(startOf('textsBackOn', false).typed.kwame).toBeUndefined();
    expect(startOf('attachmentsNotKept', false).matched).toBe('Camille Dubois');
  });

  it('writes Soirely’s text as l10n settled it, counted with the link as built', () => {
    const later = noticeSmsOf(HOSTS, EVENT);
    const first = noticeSmsOf(HOSTS, EVENT, true);

    expect(later.text).toBe(
      "Adaeze Obi and Tunde Bakare: a new message about Adaeze & Tunde's wedding. Read it here: [their own link]",
    );
    expect([later.chars, later.parts]).toEqual([154, 1]);
    expect(first.text.endsWith('\nReply STOP to opt out.')).toBe(true);
    expect([first.chars, first.parts]).toEqual([177, 2]);
    expect(smsHead(later)).toBe('SMS · 1 part · GSM-7 · 154 characters');
  });

  it('prices a text by its parts and a WhatsApp message by the number’s country', () => {
    expect(noticeCreditsOf('kwame', 'sms')).toBe(9);
    expect(noticeCreditsOf('lucia', 'sms')).toBe(14);
    expect(noticeCreditsOf('valentina', 'wa')).toBe(2);
    expect(noticeCreditsOf('ines', 'email')).toBe(0);
  });

  it('gives each refusal its reason, its short reason and Who it reached’s mark', () => {
    const blocks = [
      'notAgreed',
      'noTemplate',
      'stoppedWhatsApp',
      'textedStop',
      'bouncing',
      'spam',
      'unsubscribed',
    ] as const;

    expect(blocks.map((block) => reasonOf(block, 'Spanish'))).toEqual([
      'Has not agreed to WhatsApp',
      'Soirely’s WhatsApp message cannot be sent in Spanish at the moment.',
      'Stopped WhatsApp',
      'Texted STOP on Mon, Nov 2 at 21:40. Texting START brings texts back.',
      'Address is bouncing',
      'Reported an earlier email as spam',
      'Unsubscribed',
    ]);
    expect(blocks.map((block) => notSentWhy(block, 'Spanish'))).toEqual([
      'Has not agreed to WhatsApp',
      'WhatsApp message unavailable in Spanish',
      'Stopped WhatsApp',
      'Texted STOP',
      'Address is bouncing',
      'Reported an earlier email as spam',
      'Unsubscribed',
    ]);
    expect(blocks.map(markOf)).toEqual([
      'notsent',
      'notsent',
      'optout',
      'optout',
      'notsent',
      'notsent',
      'optout',
    ]);
    expect(languageOf('lucia')).toBe('Spanish');
    expect(languageOf('lucia', 'pt')).toBe('espanhol');
  });

  it('offers the other channels that can tell them now, or none', () => {
    expect(refusalOf('wa', { wa: 'notAgreed' }, ['email', 'sms'], 'English')?.others).toEqual([
      'email',
      'sms',
    ]);
    expect(refusalOf('email', { email: 'bouncing' }, [], 'Portuguese')?.others).toEqual([]);
    expect(
      refusalOf('wa', { wa: 'noTemplate' }, ['email', 'sms'], 'Spanish', (one) => one === 'email')
        ?.others,
    ).toEqual(['email']);
    expect(refusalOf('email', { sms: 'textedStop' }, ['sms'], 'English')).toBeNull();
  });

  it('offers SMS in noticeUnsubscribedSms, where the email is unsubscribed and the number never stopped', () => {
    const m = startOf('noticeUnsubscribedSms', false);
    const kase = caseFor(m, 'kwame');

    expect(tellingBy(m, 'kwame')).toBe('email');
    expect(guestOf(m, 'kwame').asked.where).toBe('email');
    expect(refusalOf('email', kase?.blocks ?? {}, kase?.others ?? [], 'English')).toEqual({
      block: 'unsubscribed',
      reason: 'Unsubscribed',
      mark: 'optout',
      others: ['sms'],
    });
    expect(
      noticeCostOf(reduce(m, { type: 'tellBy', key: 'kwame', channel: 'sms' }), 'kwame'),
    ).toMatchObject({
      channel: 'sms',
      credits: 9,
    });
  });

  it('turns Kwame to WhatsApp in noticeNoConsent, and a picked channel puts its cost back', () => {
    const m = startOf('noticeNoConsent', false);

    expect(tellingBy(m, 'kwame')).toBe('wa');
    expect(guestOf(m, 'kwame').asked.day).toBe('2026-11-01');
    const sms = reduce(m, { type: 'tellBy', key: 'kwame', channel: 'sms' });

    expect(noticeCostOf(sms, 'kwame')).toEqual({
      channel: 'sms',
      credits: 9,
      after: 1491,
      waits: false,
    });
  });

  it('puts the answer on their page as Not sent when sent without a channel', () => {
    const sent = answered(startOf('noticeStopped', false), 'kwame');
    const answer = sent.answers.kwame;

    expect(answer?.refused).toEqual({ reason: 'Texted STOP', mark: 'optout' });
    expect(sent.balance).toBe(startOf('noticeStopped', false).balance);
    expect(sent.typed.kwame).toBe('');
    expect(answered(startOf('noticeNoTemplate', false), 'lucia').answers.lucia?.refused).toEqual({
      reason: 'WhatsApp message unavailable in Spanish',
      mark: 'notsent',
    });
  });

  it('sends as the template once the 24 hours closed, and the alert goes', () => {
    const m = startOf('noticeWindowClosed', false);

    expect(m.notice?.windowClosed).toBe(true);
    expect(noticeCostOf(m, 'lucia')?.after).toBe(1496);
    const sent = answered(m, 'lucia');

    expect(sent.notice?.windowClosed).toBe(false);
    expect(sent.answers.lucia?.refused).toBeUndefined();
    expect(sent.balance).toBe(1496);
  });

  it('lets a notice wait for quiet hours, and still takes its credits', () => {
    const m = startOf('noticeQuiet', false);

    expect(quietLine('wa', '09:00')).toBe('This WhatsApp message waits until 09:00, their time.');
    expect(quietLine('sms', '09:00')).toBe('This text waits until 09:00, their time.');
    expect(quietLine('email', '09:00')).toBeNull();
    const sent = answered(m, 'valentina');

    expect(sent.answers.valentina?.waits).toBe('Waiting until 09:00, their time');
    expect(sent.balance).toBe(m.balance - 2);
  });

  it('puts Valentina third in Needs you, and Lucía’s question of yesterday last', () => {
    const quiet = sectionsOf(startOf('noticeQuiet', false)).needs.map((id) =>
      id.kind === 'draft' ? id.id : id.key,
    );
    const closed = sectionsOf(startOf('noticeWindowClosed', false)).needs.map((id) =>
      id.kind === 'draft' ? id.id : id.key,
    );

    expect(quiet.slice(0, 4)).toEqual(['ines', 'lucia', 'valentina', 'kwame']);
    expect(closed.at(-1)).toBe('lucia');
    expect(badgeOf(startOf('noticeQuiet', false))).toEqual({
      waiting: 4,
      notMatched: 1,
      total: 5,
    });
  });

  it('keeps noticeWaits’ wait for Ask an owner, with Email to tell them now', () => {
    const m = startOf('noticeAskOwner', false);

    expect(m.balance).toBe(2);
    expect(m.reader).toBe('Bisi Okafor');
    expect(noticeCostOf(m, 'lucia')?.waits).toBe(true);
    expect(tellNowBy(m, 'lucia')).toEqual(['email']);
    expect(startOf('noticeAskFailed', false).notice?.ask).toBe('failed');
    expect(startOf('noticeAskLimited', false).notice?.ask).toBe('limited');
  });

  it('gives a Read-only member no actions, and the conversation’s lines their words', () => {
    const m = startOf('readOnly', false);

    expect(stoppingOf(m).manage).toBe(false);
    expect(m.reader).toBe('Kofi Mensah');
    expect(['ines', 'lucia', 'kwame'].map((key) => headLineOf(m, key as 'ines'))).toEqual([
      'Portuguese',
      'Spanish',
      'English',
    ]);
    expect(headLineOf(startOf(null, false), 'lucia')).toBe('lucia.ortega@gmail.com');
    expect(sayNotice.sharedBy('+44 7700 900412', 2)).toBe('+44 7700 900412 · shared by 2 guests');
    expect(sayNotice.attachmentsNotKept(1)).toBe('1 attachment not kept');
    expect(sayNotice.attachmentsNotKept(2)).toBe('2 attachments not kept');
    expect(sayNotice.stoppedTexts('Kwame Mensah')).toBe('Kwame Mensah stopped receiving SMS');
  });

  it('tells a guest no channel can tell that they see it on their page, and puts no notice under the answer', () => {
    const m = startOf('noChannel', false);
    const sent = reduce(m, { type: 'answer', key: 'marta', text: m.typed.marta ?? '' });

    expect(m.typed.marta).toBe('You are welcome, Marta. See you on Thursday.');
    expect(headLineOf(m, 'marta')).toBe('');
    expect(tellNowBy(m, 'marta')).toEqual([]);
    expect(noticeLineOf(nameOf(guestOf(m, 'marta')), caseFor(m, 'marta') ?? {}, 'WhatsApp')).toBe(
      'Your answer goes on Marta Silva’s page.\nNo channel can tell them. They see your answer when they next open their page.',
    );
    expect(sent.answers.marta?.untold).toBe(true);
    expect(tellsOfAnswer(sent.answers.marta ?? {})).toBe(false);
    expect(sent.balance).toBe(m.balance);
  });

  it('opens an answer no channel told with its page line, Not seen yet or Seen', () => {
    const notSeen = startOf('noChannelNotSeen', false).answers.marta;
    const seen = startOf('noChannelSeen', false).answers.marta;

    expect(notSeen).toMatchObject({ seen: null, untold: true, time: '09:20' });
    expect(seen).toMatchObject({ seen: '09:31', untold: true, time: '09:20' });
    expect(tellsOfAnswer(seen ?? {})).toBe(false);
  });

  it('writes the page line under an answer no channel told, and no notice line', () => {
    const notSeen = startOf('noChannelNotSeen', false).answers.marta;
    const seen = startOf('noChannelSeen', false).answers.marta;
    if (notSeen == null || seen == null) throw new Error('marta has no answer');

    expect(answerBits(notSeen, READER).map((bit) => bit.word)).toEqual([
      W.onGuestPage,
      say.byAt(READER, '09:20'),
      W.notSeenYet,
    ]);
    expect(answerBits(seen, READER).map((bit) => bit.word)).toEqual([
      W.onGuestPage,
      say.byAt(READER, '09:20'),
      say.seenAt('09:31'),
    ]);
  });

  it('names the guest’s page under a message from it, as the product does', () => {
    const ines = guestOf(startOf(null, false), 'ines');

    expect(ines.asked.where).toBe('page');
    expect(guestWhereWord(ines.asked.where)).toBe('On the guest’s page');
    expect(guestWhereWord('wa')).toBe('WhatsApp');
  });

  it('previews an answer in Done as the guest’s page and its first line, with no You: (18 Dec)', () => {
    for (const state of ['noChannelNotSeen', 'noChannelSeen'] as const) {
      const answer = startOf(state, true).answers.marta;

      expect(answer).toBeDefined();
      expect(answerPreview(answer!)).toBe(`On the guest’s page · ${answer!.text.split('\n')[0]}`);
      expect(answerPreview(answer!)).not.toContain('You:');
    }
    expect(answerPreview({ text: 'Of course.\nSee you Thursday.' })).toBe(
      'On the guest’s page · Of course.',
    );
  });

  it('builds an answered guest’s row line from that preview alone, with no sender added (18 Dec)', () => {
    const list = readFileSync(join('src', 'demo', 'messages', 'MessagesList.tsx'), 'utf8');

    expect(list).toMatch(/line:\s*answer != null\s*\?\s*answerPreview\(answer\)\s*:/u);
    expect(list).not.toMatch(/say\.you\b|You: /u);
  });

  it('leaves an answer no channel told in Done with neither triage action', () => {
    expect(answeredOf(startOf('noChannelNotSeen', false), 'marta')).toBe(true);
    expect(answeredOf(startOf('noChannelSeen', true), 'marta')).toBe(true);
    expect(answeredOf(startOf('noChannelLongName', false), 'marta')).toBe(true);
    expect(answeredOf(startOf('noChannel', false), 'marta')).toBe(false);
  });

  it('opens qa5’s long name on a guest no channel can tell, answered and seen, with no line under it (#191325)', () => {
    const m = startOf('noChannelLongName', false);

    expect(nameOf(guestOf(m, 'marta'))).toBe(LONGER_NAME);
    expect([...LONGER_NAME].length).toBeGreaterThanOrEqual(60);
    expect(headLineOf(m, 'marta')).toBe('');
    expect(m.answers.marta).toMatchObject({ seen: '09:31', untold: true });
  });

  it('opens a name too wide to centre and narrow enough for the bar, answered, with no line under it (PR #7704)', () => {
    const m = startOf('noChannelMediumName', false);

    expect(nameOf(guestOf(m, 'marta'))).toBe(MEDIUM_NAME);
    expect(headLineOf(m, 'marta')).toBe('');
    expect(answeredOf(m, 'marta')).toBe(true);
  });

  it('opens the same long name before it is done, in a phone layout too narrow for the bar’s actions (sc-191337)', () => {
    const m = startOf('noChannelLongNameCrowded', false);

    expect(nameOf(guestOf(m, 'marta'))).toBe(LONGER_NAME);
    expect(headLineOf(m, 'marta')).toBe('');
    expect(answeredOf(m, 'marta')).toBe(false);
    expect(m.notice?.narrow).toBe(CROWDED_WIDTH);
    expect(startOf('noChannelLongName', false).notice?.narrow).toBeUndefined();
  });

  it('names a guest with no name Unnamed guest, and keeps their number', () => {
    const m = startOf('unnamedGuest', false);
    const guest = guestOf(m, 'valentina');

    expect(nameOf(guest)).toBe('Unnamed guest');
    expect(guest.initials).toBe('');
    expect(headLineOf(m, 'valentina')).toBe('+57 310 555 0142');
    expect(noticeLineOf(nameOf(guest), caseFor(m, 'valentina') ?? {}, 'WhatsApp')).toBe(
      'Your answer goes on their page. Soirely tells them by WhatsApp.',
    );
    expect(nameOf(guestOf(startOf(null, false), 'valentina'))).toBe('Valentina Restrepo');
  });

  it('tells a guest with no name and no channel that only their page holds it, with no notice or Seen line', () => {
    const m = startOf('unnamedNoChannel', false);
    const sent = reduce(m, { type: 'answer', key: 'marta', text: m.typed.marta ?? '' });

    expect(nameOf(guestOf(m, 'marta'))).toBe('Unnamed guest');
    expect(headLineOf(m, 'marta')).toBe('');
    expect(tellNowBy(m, 'marta')).toEqual([]);
    expect(noticeLineOf(nameOf(guestOf(m, 'marta')), caseFor(m, 'marta') ?? {}, 'WhatsApp')).toBe(
      'Your answer goes on their page.\nNo channel can tell them. They see your answer when they next open their page.',
    );
    expect(sent.answers.marta?.untold).toBe(true);
    expect(tellsOfAnswer(sent.answers.marta ?? {})).toBe(false);
    expect(sent.balance).toBe(m.balance);
  });

  it('keeps the notice and Seen line on an answer a channel tells', () => {
    const m = startOf('unnamedGuest', false);
    const sent = reduce(m, { type: 'answer', key: 'valentina', text: 'See you there' });

    expect(sent.answers.valentina?.untold).toBeUndefined();
    expect(tellsOfAnswer(sent.answers.valentina ?? {})).toBe(true);
    expect(noticeLineOf('Kwame Mensah', {}, 'WhatsApp')).toBeUndefined();
  });

  it('refuses the notice to a guest with no name in the their-page form, and offers email', () => {
    const m = startOf('unnamedRefused', false);

    expect(nameOf(guestOf(m, 'valentina'))).toBe('Unnamed guest');
    expect(refusalOf('wa', { wa: 'notAgreed' }, ['email'], 'Spanish')?.others).toEqual(['email']);
    expect(sayNotice.cannotTell(NW.unnamedGuest, 'WhatsApp')).toBe(
      'Your answer goes on their page. Soirely cannot tell them by WhatsApp.',
    );
    expect(sayNotice.cannotTell('Kwame Mensah', 'WhatsApp')).toBe(
      'Your answer goes on Kwame Mensah’s page. Soirely cannot tell them by WhatsApp.',
    );
    const told = reduce(m, { type: 'tellBy', key: 'valentina', channel: 'email' });

    expect(tellingBy(told, 'valentina')).toBe('email');
  });

  it('names two senders Change guest can move, and asks which one the move is for', () => {
    const m = startOf('severalSenders', false);

    expect(headLineOf(m, 'kwame')).toBe('2 senders matched by hand or shared');
    expect(caseFor(m, 'kwame')?.senders?.map((one) => one.address)).toEqual([
      'kwame.mensah@outlook.com',
      '+44 7700 900412',
    ]);
    expect(sayNotice.moveHint('+44 7700 900412', 'Abena Mensah')).toBe(
      'Existing and future messages from +44 7700 900412 will move to Abena Mensah in this event. The guest’s contact details stay the same.',
    );
  });

  it('names the one number Change guest moves under the title, and no number for two senders or without guests.manage', () => {
    const shared = startOf('sharedNumber', false);
    const one = matchWords(
      matchFeedOf({ ...shared, open: { kind: 'guest', key: 'kwame' } }),
      0,
      'Kwame Mensah',
    );
    const unmanaged = matchWords(
      matchFeedOf({ ...shared, noManage: true, open: { kind: 'guest', key: 'kwame' } }),
      0,
      'Kwame Mensah',
    );
    const several = startOf('severalSenders', false);
    const two = matchWords(
      matchFeedOf({ ...several, open: { kind: 'guest', key: 'kwame' } }),
      0,
      'Kwame Mensah',
    );

    expect(one.number).toBe('+44 7700 900412');
    expect(one.senders).toEqual([]);
    expect(unmanaged.number).toBeNull();
    expect(two.number).toBeNull();
  });

  it('opens Who is this? from a tap with an empty search, as the product does, and only the matchPicker board with its drawn one (#196536)', () => {
    const m = startOf('severalSendersNoAddresses', false);
    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'kwame' } });
    const board = matchFeedOf(startOf('matchPicker', false));

    expect(openingSearch(feed, false)).toBe('');
    expect(openingSearch(board, false)).toBe('');
    expect(openingSearch(board, true)).toBe('Dubois');
  });

  it('keeps the matchPicker board’s drawn search only until the first close, so a reopen starts empty (#196536)', () => {
    const board = matchFeedOf(startOf('matchPicker', false));
    let seeded = true;
    const searches = [true, false, true, false, true].map((matching) => {
      seeded = stillSeeded(seeded, matching);
      return openingSearch(board, seeded);
    });

    expect(searches[0]).toBe('Dubois');
    expect(searches[2]).toBe('');
    expect(searches[4]).toBe('');
  });

  it('names the senders by channel, never by address, without guests.manage', () => {
    const m = startOf('severalSendersNoAddresses', false);

    expect(addressesHidden(m)).toBe(true);
    expect(headLineOf(m, 'kwame')).toBe('2 senders matched by hand or shared');

    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'kwame' } });
    const email = matchWords(feed, 0, 'Kwame Mensah');
    const number = matchWords(feed, 1, 'Kwame Mensah');

    expect(feed.address).toBeUndefined();
    expect(email.senders.map((one) => [one.title, one.line])).toEqual([
      ['Email address', 'Email · matched by hand'],
      ['Phone number', 'SMS · shared by 2 guests'],
    ]);
    expect(feed.picks).toEqual([
      { name: 'Kwame Mensah', line: '' },
      { name: 'Abena Mensah', line: '' },
    ]);
    expect(email.hint).toBe(
      'Existing and future messages from this email address will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
    );
    expect(number.hint).toBe(
      'Existing and future messages from this phone number will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
    );
    expect(JSON.stringify([feed, email, number])).not.toMatch(/@|\+44/u);
  });

  it('tells alike senders apart by number and last message, without addresses', () => {
    const m = startOf('severalSendersAlike', false);
    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'kwame' } });
    const words = matchWords(feed, 1, 'Kwame Mensah');

    expect(feed.moves).toBe(true);
    expect(latestSenderOf(feed.senders)).toBe(1);
    expect(words.senders.map((one) => [one.title, one.line])).toEqual([
      ['Email address 1', 'Email · matched by hand · last message at 08:52'],
      ['Email address 2', 'Email · matched by hand · last message at 09:14'],
    ]);
    expect(words.hint).toBe(
      'Existing and future messages from this email address will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
    );
    expect(JSON.stringify([feed, words])).not.toMatch(/@/u);
  });

  it('times neither the email nor the SMS sender, told apart by channel, without addresses', () => {
    const m = startOf('severalSendersTimed', false);
    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'kwame' } });
    const words = matchWords(feed, 1, 'Kwame Mensah');

    expect(addressesHidden(m)).toBe(true);
    expect(feed.senders.map((one) => one.last)).toEqual(['08:52', '09:14']);
    expect(words.senders.map((one) => [one.title, one.line])).toEqual([
      ['Email address', 'Email · matched by hand'],
      ['Phone number', 'SMS · shared by 2 guests'],
    ]);
    expect(words.hint).toBe(
      'Existing and future messages from this phone number will move to Kwame Mensah in this event. The guest’s contact details stay the same.',
    );
    expect(JSON.stringify([feed, words])).not.toMatch(/@|\+44/u);
  });

  it('numbers alike SMS senders and times only the one with a last message, without addresses', () => {
    const m = startOf('severalSendersAlikeUntimed', false);
    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'kwame' } });
    const words = matchWords(feed, 1, 'Kwame Mensah');

    expect(addressesHidden(m)).toBe(true);
    expect(words.senders.map((one) => [one.title, one.line])).toEqual([
      ['Phone number 1', 'SMS · shared by 2 guests · last message at 09:14'],
      ['Phone number 2', 'SMS · shared by 2 guests'],
    ]);
    expect(JSON.stringify([feed, words])).not.toMatch(/@|\+44/u);
  });

  it('matches the unknown sender without an address, without guests.manage', () => {
    const m = startOf('severalSendersNoAddresses', false);
    const feed = matchFeedOf({ ...m, open: { kind: 'guest', key: 'unknown' } });
    const words = matchWords(feed, 0, 'Camille Dubois');

    expect(feed.moves).toBe(false);
    expect(feed.picks.every((one) => one.line === '')).toBe(true);
    expect(words.hint).toBe(
      'Future emails from this sender will go to Camille Dubois’s conversation in this event. The guest’s contact details stay the same.',
    );
    expect(JSON.stringify([feed, words])).not.toMatch(/@|\+234|No email/u);

    const shown = matchWords(matchFeedOf(startOf('notMatched', false)), 0, 'Camille Dubois');

    expect(shown.hint).toMatch(/@/u);
  });

  it('leaves out a part of the badge that is 0, and shows no badge at 0', () => {
    expect(say.counts(0, 1)).toBe('1 not matched');
    expect(say.badgeName(0, 1)).toBe('Messages, 1 not matched');
    expect(say.badgeName(3, 0)).toBe('Messages, 3 waiting');
    expect(say.counts(3, 1)).toBe('3 waiting · 1 not matched');
    const none = ['ines', 'lucia', 'kwame', 'unknown'].reduce(
      (m, key) => reduce(m, { type: 'markDone', key: key as 'ines' }),
      startOf(null, false),
    );

    expect(badgeOf(none)?.total).toBe(0);
    expect(badgeShown(none)).toBeNull();
  });
});
