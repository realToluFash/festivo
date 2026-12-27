import { BOARD_OF, type StateKey, STATE_KEYS, stateHref } from './writeStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  messages: ['Messages', 'Write to guests on a phone, New on an iPad, over the conversations'],
  new: ['A new message', 'Empty, to All guests by email, with the keyboard up'],
  to: ['To', 'Who it is to: a saved audience, one of six presets, chosen guests or a filter'],
  filter: ['Filter guests', 'Two conditions, how many match, who they are, and a name to save'],
  choose: ['Choose guests', 'Everybody by name, three of them ticked'],
  written: ['A message written', 'To Coming, 64 guests, by email'],
  'no-channel': ['No channel ticked', 'On each page, with nobody told; the title stays'],
  insert: ['Insert', 'The four words each guest gets their own of'],
  preview: ['Preview', 'As one guest: their page, and the email Soirely sends'],
  'preview-no-email': ['Preview, a guest with no email', 'Page only, and why'],
  check: ['The check', 'What Send does, before it does it'],
  later: ['When it goes', 'Later, at a day and time in the event’s own time zone'],
  scheduled: ['A scheduled message', 'When it goes, Edit, Send now and Cancel'],
  counting: ['Ten seconds to cancel', 'The count really runs; Cancel puts the message back'],
  sms: ['SMS as well', 'What email and SMS each reach, before the check'],
  'check-few-credits': ['The check, too few credits', '6 go and the rest wait'],
  'check-no-credits': ['The check, no credits', 'Every SMS waits; the email goes either way'],
  'check-three': ['The check, all three channels', 'Email, SMS and WhatsApp, in one check'],
  'check-no-channel': ['The check, no channel', 'On 64 pages, and nobody is told'],
  'not-sent': ['It did not go', 'The refusal stays in the check, and Send tries again'],
  unfinished: ['A message left unfinished', 'One row over the conversations'],
  'draft-event': ['Messages in a draft', 'Nobody can be written to until the event is live'],
  'no-conversations': ['No conversations yet', 'The first message, on Monday 14 September'],
  'cannot-send': ['Cannot send', 'Somebody who may read Messages and not change them'],
  scrolled: ['Messages, scrolled', 'The title and Write stay (a phone)'],
  'same-guests': ['The same guests in Guests', 'Guests and Messages count the same people'],
  'check-three-end': ['The check, its end', 'All three channels, at the last action'],
  'check-ask-owner': ['The check, no billing', 'Ask an owner stands beside sending without'],
  'check-texts-alone': ['The check, SMS alone', 'No credits, so nothing goes at once'],
  'sent-waiting': ['Sent, every SMS waiting', '58 wait for credits, with a way to them'],
  'waiting-in-list': ['Waiting for credits, in the list', 'A row over the conversations (a phone)'],
  waiting: ['Waiting for credits', '58 SMS messages in the order they were held'],
  'check-chosen': ['The check, enough credits', 'Three chosen guests, and nothing waits'],
  'check-filter': ['The check, a filter', 'No title, and every condition named'],
  cancelled: ['Cancelled', 'The whole message back in the box, with the keyboard up'],
  'choose-search': ['Choose guests, a search', 'A search hides ticks and keeps them'],
  'new-with-draft': [
    'New, with a message open',
    'The open one is saved once, and a blank one opens',
  ],
  'first-opened-again': ['The saved message again', 'Its audience, title, words and channels'],
  'check-whatsapp-alone': ['The check, WhatsApp alone', 'Six credits for those who agreed'],
  'both-paid': ['SMS and WhatsApp as well', 'All three ticked in the box'],
  whatsapp: ['WhatsApp alone', 'Only those who agreed to it are told'],
  'check-one': ['The check, one guest', 'To one selected guest (not drawn)'],
  'later-paid': ['When it goes, with SMS', 'Credits are worked out when it goes (not drawn)'],
  'scheduled-paid': ['Scheduled, with SMS', 'The same line on its page (not drawn)'],
  'walk-in': [
    'An event with a walk-in',
    'Counted in the totals, with no page to write to (not drawn)',
  ],
};

export interface WriteBoard {
  title: string;
  what: string;
  href: string;
}

export const WRITE_BOARDS: readonly WriteBoard[] = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];
  const board = BOARD_OF[state];

  return {
    title,
    what: board == null ? what : `${what} (board ${Number(board)})`,
    href: stateHref(state),
  };
});
