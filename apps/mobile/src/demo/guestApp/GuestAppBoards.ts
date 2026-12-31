import type { Href } from 'expo-router';

import {
  changeDraft,
  DRAFT_MESSAGE,
  FIRST_CODE,
  type GuestState,
  NEW_ADDRESS,
  NOTHING_SAVED,
  ON_THE_DAY,
  reconnect,
  sendAnswer,
  sendMessage,
  START,
  startAnswer,
  WAITING_NUMBER,
  write,
} from './guestAppModel.ts';
import type { GuestParams, GuestScreen } from './guestNav.ts';

export interface GuestBoard {
  title: string;
  what: string;
  /** Screens opened in turn, so Back works as if the guest had walked there. */
  path: readonly (readonly [GuestScreen, GuestParams?])[];
  state?: GuestState;
}

const ireti: GuestParams = { of: 'ireti' };
const closed: GuestState = { ...START, moment: 'closed' };
const dropped: GuestState = { ...ON_THE_DAY, link: 'dropped' };
const cold: GuestState = { ...ON_THE_DAY, link: 'cold' };
const answering = startAnswer(START, 'ireti');
const one = changeDraft(answering, { guest: false });
const answeredOne = sendAnswer(one);
const written = write(START, 'ireti', DRAFT_MESSAGE);
const web = sendAnswer({ ...answering, saved: START.saved.filter((id) => id !== 'ireti') });
const unsaved: GuestState = { ...START, alerts: 'off', saved: web.saved };
const newcomer: GuestState = { ...NOTHING_SAVED, answers: web.answers };

const list = ['list'] as const;
const invitation = ['invitation', ireti] as const;
const profile = ['profile'] as const;
const contacts = ['contacts'] as const;

/** The approved boards of Soirely Guest by their numbers on the canvas; each opens in its own state. */
export const GUEST_BOARDS: Readonly<Record<string, readonly GuestBoard[]>> = {
  'the list': [
    {
      title: '1, 2, 74, 76 · Invitations',
      what: 'Start here: every screen opens from it',
      path: [list],
    },
    {
      title: '73, 192 · Tablet, landscape',
      what: 'The same list on a tablet turned on its side: the invitation opens beside it',
      path: [list],
    },
    {
      title: '4 · Nothing saved yet',
      what: 'A new profile, and How to find a link (5)',
      path: [list],
      state: NOTHING_SAVED,
    },
    {
      title: '6 · Loading',
      what: 'The list’s place as shapes',
      path: [list],
      state: { ...START, link: 'loading' },
    },
    {
      title: '7 · Connection lost',
      what: 'The list stays, with when it was last updated',
      path: [list],
      state: dropped,
    },
    {
      title: '8 · Opened with no connection',
      what: 'Then the codes saved on this phone (23)',
      path: [list],
      state: cold,
    },
    {
      title: '9 · No longer here',
      what: 'An invitation replaced or withdrawn',
      path: [list, ['gone']],
    },
    {
      title: '170 · The day itself',
      what: 'Ireti at 40 is today',
      path: [list],
      state: ON_THE_DAY,
    },
  ],
  'an invitation': [
    {
      title: '10, 11 · The invitation',
      what: 'Card, answer, calendar, place, table',
      path: [list, invitation],
    },
    {
      title: '12 · The invitation card',
      what: 'Zoom in and close',
      path: [list, invitation, ['card', ireti]],
    },
    {
      title: '13, 14 · On the day',
      what: 'The code comes first',
      path: [list, invitation],
      state: ON_THE_DAY,
    },
    {
      title: '171 · The card on the day',
      what: 'The new time above the original card',
      path: [list, invitation, ['card', ireti]],
      state: ON_THE_DAY,
    },
    {
      title: '15 · The time has changed',
      what: 'Was 18:00, now 19:00',
      path: [list, ['changed']],
      state: ON_THE_DAY,
    },
    {
      title: '16 · Called off',
      what: 'With the hosts’ message',
      path: [list, ['invitation', { of: 'lunch' }]],
    },
    {
      title: '17 · After the event',
      what: 'A keepsake, with a thank you',
      path: [list, ['invitation', { of: 'kemi' }]],
    },
    {
      title: '18 · No connection',
      what: 'No old details are shown',
      path: [list, invitation],
      state: dropped,
    },
    {
      title: '172 · Answers closed',
      what: 'Three days before',
      path: [list, invitation],
      state: closed,
    },
    {
      title: '30 · The event is paused',
      what: 'No code, and no changes to an answer',
      path: [list, invitation, ['answer', ireti]],
      state: { ...START, paused: true },
    },
    {
      title: '244 · More, with notifications off',
      what: 'Open the three dots: this event’s choice is kept',
      path: [list, invitation],
      state: { ...START, alerts: 'off' },
    },
    {
      title: '235 · More, with notifications blocked',
      what: 'Open the three dots',
      path: [list, invitation],
      state: { ...START, alerts: 'blocked' },
    },
  ],
  'the door code': [
    {
      title: '20, 173, 77 · Your code',
      what: 'Checked just now',
      path: [list, ['invitation', { of: 'ireti', tab: 'code' }]],
      state: ON_THE_DAY,
    },
    {
      title: '21 · Offline at the door',
      what: 'The saved code',
      path: [list, ['codes'], ['invitation', { of: 'ireti', tab: 'code' }]],
      state: cold,
    },
    {
      title: '22 · A code that has expired',
      what: 'Connect once, or give your name',
      path: [list, ['codes'], ['invitation', { of: 'wedding', tab: 'code' }]],
      state: cold,
    },
    {
      title: '23 · The codes on this phone',
      what: 'Both saved codes',
      path: [list, ['codes']],
      state: cold,
    },
    {
      title: '175 · A code that isn’t here',
      what: 'What to do at the door',
      path: [list, ['codes'], ['no-code']],
      state: cold,
    },
    {
      title: '176 · Withdrawn while offline',
      what: 'Check again: the code has gone, and so has the invitation (227)',
      path: [list, ['codes'], ['invitation', { of: 'ireti', tab: 'code' }]],
      state: { ...cold, withdrawing: 'ireti' },
    },
    {
      title: '228 · The codes after that',
      what: 'Only the dinner’s code is left',
      path: [list, ['codes']],
      state: { ...reconnect({ ...cold, withdrawing: 'ireti' }), link: 'cold' },
    },
  ],
  'an answer': [
    {
      title: '24 to 28 · Changing an answer',
      what: 'Choose, who is coming, check, send',
      path: [list, invitation, ['answer', ireti]],
      state: answering,
    },
    {
      title: '179, 180, 229 · For one',
      what: 'Dapo can’t come',
      path: [list, invitation, ['answer', ireti], ['who', ireti], ['check', ireti]],
      state: one,
    },
    {
      title: 'The list after that',
      what: 'One person everywhere',
      path: [list],
      state: answeredOne,
    },
    {
      title: '27 · Not sent',
      what: 'Send it: the first try fails, and the second goes',
      path: [list, invitation, ['answer', ireti], ['who', ireti], ['check', ireti]],
      state: { ...answering, failNext: 'answer' },
    },
    {
      title: '177, 178 · Bisi’s answer',
      what: 'A second invitation to the same wedding',
      path: [list, ['invitation', { of: 'bisi' }], ['answer', { of: 'bisi' }]],
      state: startAnswer(START, 'bisi'),
    },
    {
      title: '29 · Answers have closed',
      what: 'Write to Ireti instead',
      path: [list, invitation, ['answer', ireti]],
      state: closed,
    },
  ],
  messages: [
    {
      title: '31 · Messages',
      what: 'Write one: it joins the conversation',
      path: [list, ['invitation', { of: 'ireti', tab: 'messages' }]],
    },
    {
      title: '32 · Nothing yet',
      what: 'Bisi’s invitation',
      path: [list, ['invitation', { of: 'bisi', tab: 'messages' }]],
    },
    {
      title: '33, 242 · Not sent',
      what: 'The notice stays until the words change or it is sent',
      path: [list, ['invitation', { of: 'ireti', tab: 'messages' }]],
      state: sendMessage({ ...written, failNext: 'message' }, 'ireti'),
    },
    {
      title: '181 · Sent',
      what: 'Its words are there once',
      path: [list, ['invitation', { of: 'ireti', tab: 'messages' }]],
      state: sendMessage(written, 'ireti'),
    },
    {
      title: '34 · Not taking messages',
      what: 'The conversation can still be read',
      path: [list, ['invitation', { of: 'ireti', tab: 'messages' }]],
      state: { ...START, quiet: true },
    },
    {
      title: '35 · Ended',
      what: 'After an event',
      path: [list, ['invitation', { of: 'kemi', tab: 'messages' }]],
    },
  ],
  notifications: [
    {
      title: '36, 37 · The offer',
      what: 'Asked after the first save',
      path: [list, ['alerts-offer']],
      state: { ...START, alerts: 'off' },
    },
    {
      title: '38, 182 · Notifications',
      what: 'This phone, then each event',
      path: [list, profile, ['notifications']],
    },
    {
      title: '39 · Blocked by the phone',
      what: 'Each event’s choice is kept',
      path: [list, profile, ['notifications']],
      state: { ...START, alerts: 'blocked' },
    },
    {
      title: '40 · On the lock screen',
      what: 'It never names the event; it opens the change',
      path: [['lock-screen']],
      state: ON_THE_DAY,
    },
    {
      title: '41 · Opened while signed out',
      what: 'The passkey comes first',
      path: [['lock-screen', { fresh: '1' }]],
      state: ON_THE_DAY,
    },
  ],
  'saving an invitation': [
    {
      title: '44 · The web page after an answer',
      what: 'The app is offered once',
      path: [['web', ireti]],
      state: newcomer,
    },
    {
      title: '46, 47, 48, 50 · Saving it',
      what: 'Any six digits pass, except 306914',
      path: [['save']],
      state: unsaved,
    },
    {
      title: '49, 184 · It couldn’t be saved',
      what: 'One answer for every reason',
      path: [['save'], ['save-contact'], ['save-refused']],
      state: web,
    },
    {
      title: '51, 169 · Removing it',
      what: 'Open the three dots, then Remove',
      path: [list, invitation],
    },
  ],
  'a profile and its ways in': [
    {
      title: '52 to 56 · Setting up',
      what: 'From Welcome to the first saved invitation',
      path: [['welcome']],
      state: newcomer,
    },
    {
      title: '185 · Continue without the code?',
      what: 'What is lost without it',
      path: [['recovery-code', { fresh: '1' }]],
      state: newcomer,
    },
    {
      title: '57 · Open your profile',
      what: 'Passkey, code, or neither (61)',
      path: [['welcome'], ['open-profile']],
    },
    {
      title: '58, 186, 60 · The recovery code',
      what: `Type ${FIRST_CODE}`,
      path: [['welcome'], ['open-profile'], ['recover']],
    },
    {
      title: '59 · A code that didn’t work',
      what: 'One letter is wrong',
      path: [['welcome'], ['open-profile'], ['recover', { value: FIRST_CODE.replace(/N$/u, 'M') }]],
    },
    { title: '62 · Your profile', what: 'Everything here opens', path: [list, profile] },
    {
      title: '63 · Signing out',
      what: 'What this phone forgets',
      path: [list, ['profile', { fresh: '1' }]],
    },
  ],
  'emails, numbers and data': [
    {
      title: '64 · Emails and phone numbers',
      what: 'Add, finish and remove',
      path: [list, profile, contacts],
    },
    {
      title: '65, 187, 189 · Adding one',
      what: 'Any six digits pass, except 306914',
      path: [list, profile, contacts, ['contact-add', { value: NEW_ADDRESS }]],
    },
    {
      title: '66, 188 · A code that didn’t work',
      what: 'Then a new one',
      path: [list, profile, contacts, ['contact-code', { value: WAITING_NUMBER, fresh: '1' }]],
    },
    {
      title: '67 · Already added',
      what: 'The capital letter makes no difference',
      path: [list, profile, contacts, ['contact-add', { value: 'Folake@example.com' }]],
    },
    {
      title: '68, 190 · Removing one',
      what: 'Which invitation goes with it',
      path: [list, profile, ['contacts', { value: 'work' }]],
    },
    { title: '69 · Your data', what: 'A copy, or delete', path: [list, profile, ['data']] },
    {
      title: '70, 191, 72 · Deleting a profile',
      what: 'What goes and what stays',
      path: [list, profile, ['data'], ['delete']],
    },
    {
      title: '71 · The passkey check fails',
      what: 'Continue on the passkey: nothing is deleted',
      path: [list, profile, ['data'], ['delete', { fresh: '1' }]],
      state: { ...START, failNext: 'passkey' },
    },
  ],
  'the planner’s app': [
    { title: '42 · Who a change reached', what: '29 of 31', path: [['planner-reach']] },
    {
      title: '43, 183 · One guest, the cost first',
      what: 'Six credits, then five',
      path: [['planner-reach'], ['planner-cost']],
    },
  ],
};

const every = Object.values(GUEST_BOARDS).flat();

export const guestBoard = (number: number): GuestBoard | undefined => every[number];

export const GUEST_APP_PAGES = Object.entries(GUEST_BOARDS).map(([name, boards]) => ({
  page: `221885 · Soirely Guest · ${name}`,
  boards: boards.map((board) => ({
    title: board.title,
    what: board.what,
    href: `/demo/guest-app?board=${every.indexOf(board)}` as Href,
  })),
}));
