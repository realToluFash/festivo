import {
  BOARD_OF,
  DRAWN_AGAIN,
  DRAWN_THERE,
  type StateKey,
  STATE_KEYS,
  stateHref,
} from './writeStates.ts';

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
  'check-three-small': ['The same check, a small phone', 'At 375 by 667 it scrolls, and says so'],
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
  'check-one': ['The check, one guest', 'Names the one guest who was ticked'],
  'later-paid': ['When it goes, with SMS', 'Credits are worked out when it goes'],
  'scheduled-paid': ['Scheduled, with SMS', 'The same line on its page'],
  edit: [
    'Editing a scheduled message',
    'Who and how stay as they are; Change when has its own tool',
  ],
  'edit-leaving': ['Leaving a changed edit', 'Save, Discard changes or Keep editing'],
  'edit-not-saved': ['The change did not save', 'Still on the edit, with everything typed'],
  'edit-saved': ['The change saved', 'The new words, going at the same time'],
  typing: ['Typing, To out of sight', 'The title has who it goes to under it (a phone)'],
  'typing-filter': ['Typing to a filter', 'How many match, under the title (a phone)'],
  'send-now': ['Send now', 'The check says it was scheduled, and names the event'],
  'cancel-asked': ['Cancel a scheduled message', 'One question, which names the event'],
  'edit-moved': ['The send moved', 'The new time is saved; the typed words are not yet'],
  'edit-moved-leaving': ['Leaving after the move', 'The question says the new time'],
  'edit-moved-discarded': ['Discarded, the move kept', 'The saved words, going at the new time'],
  'check-long-name': ['The longest check', 'All three channels, and an event with a long name'],
  'check-long-name-end': ['The longest check, at its end', 'Send, Later and Change it together'],
  'check-long-name-small': ['The same end, a small phone', 'At 375 by 667'],
  'check-long-name-small-top': ['The longest check, a small phone', 'As it opens, at 375 by 667'],
  'later-long-name': ['When it goes, a long name', 'The event’s name takes two lines, with SMS'],
  'edit-offline': [
    'Editing with no connection',
    'The first Save is refused, and the next one goes (not drawn)',
  ],
  'one-guest': [
    'To one guest',
    'Their name with Change, and in the bar while the keyboard hides To; Change ticks another',
  ],
  'one-guest-check': ['The check, to one guest', 'Their name over the question'],
  'one-guest-long-name': [
    'To one guest, a long name',
    'The whole name, on as many lines as it takes (not drawn)',
  ],
  'two-guests': ['To two guests', 'Choose guests and the count again'],
  'typing-one': [
    'Typing to one guest',
    'On an iPad’s side To is out of view and their name is under the title; upright To is in view',
  ],
  'typing-one-long-name': [
    'Typing to one guest, a long name',
    'The whole name under the title, with their title',
  ],
  'typing-one-long-message': [
    'Typing a long message',
    'Upright too the page rests at Message title, with their name over it',
  ],
  'typing-chosen': ['Typing to three guests', 'How many were ticked, under the title'],
  'typing-matching': ['Typing to a filter', 'How many match, under the title'],
  'typing-offline': [
    'Typing with no connection',
    'The day and time of the count, until Try again counts them',
  ],
  'typing-still-offline': [
    'Typing, and still no connection',
    'Two tries find none and say so; the third counts the guests (not drawn)',
  ],
  unsent: [
    'Not sent yet, no title',
    'The row names its one guest and shows how the message starts',
  ],
  'unsent-titled': ['Not sent yet, with a title', 'The title, and the one guest it is to'],
  'unsent-long-name': ['Not sent yet, a long name', 'The whole name, on as many lines as it takes'],
  'unsent-chosen': ['Not sent yet, to three guests', 'Chosen guests and how many, as before'],
  'unsent-empty': [
    'Not sent yet, nothing in it',
    'New message, where there is no title and no text',
  ],
  'unsent-greeting': ['Not sent yet, a field first', 'The field by the name the box gives it'],
  'unsent-greeting-alone': [
    'Not sent yet, a field alone',
    'The field’s name stands for the message',
  ],
  'unsent-link': [
    'Not sent yet, a long link first',
    'A screen reader hears that it is a link (not drawn)',
  ],
  'unsent-address': [
    'Not sent yet, a long address first',
    'A screen reader hears that it is an email address (not drawn)',
  ],
  'unsent-long-word': [
    'Not sent yet, a long word first',
    'A screen reader hears that it is a long word (not drawn)',
  ],
  'schedule-lost': [
    'Schedule, and the reply is lost',
    'Press Schedule: for eight seconds it waits, then the check offers Check status',
  ],
  'schedule-waiting': [
    'Schedule waiting for its reply',
    'It waits for good; Back or Now shows the check with the time and Send off',
  ],
  'schedule-waiting-check': [
    'The check while Schedule waits',
    'The chosen time, with Send, Later and Change it off; it waits for good',
  ],
  'schedule-unsure': [
    'Not known if it was scheduled',
    'Check status cannot tell, and is offered again; the second finds it scheduled',
  ],
  'schedule-unsure-slow': [
    'Not known, and a slow check',
    'Check status takes twelve seconds: leave, and open the row during and after it',
  ],
  'schedule-unsure-paid': [
    'Not known, all three channels',
    'The longest of these checks, with no credits lines',
  ],
  'schedule-unsure-sent': ['Not known, and it went', 'Check status opens the message, sent'],
  'schedule-unsure-cancelled': [
    'Not known, and it was cancelled',
    'Check status opens the message, with who cancelled it',
  ],
  'schedule-unsure-nobody': [
    'Not known, and nobody matched',
    'Check status opens the message, which sent nothing',
  ],
  'schedule-unsure-too-late': [
    'Not known, and it was too late',
    'Check status opens the message, not sent',
  ],
  'schedule-unsure-finished': [
    'Not known, and the event finished',
    'Check status opens the message, cancelled by Soirely',
  ],
  'schedule-unsure-refused': [
    'Not known, and it was refused',
    'Check status brings Send and Later back; Later opens on the same time',
  ],
  'schedule-unsure-refused-past': [
    'Refused, and its time is now too soon',
    'After Check status, Later opens on the time with both boxes and the rule in red',
  ],
  'schedule-offline': [
    'Schedule with no connection',
    'Press Schedule: the check says it was not scheduled; Later and Schedule try again',
  ],
  'schedule-no-access': [
    'Not known, and access is gone',
    'Check status opens the refusal, with nothing of the message',
  ],
  'schedule-reopened': [
    'Messages, a schedule not known',
    'The app was closed and opened; its row opens the check, which cannot tell yet',
  ],
  'schedule-reopened-waiting': [
    'Messages, closed while Schedule waited',
    'The same row; Check status finds it scheduled, and nothing is scheduled again',
  ],
  'schedule-reopened-still': [
    'Messages, a check that could not tell',
    'The row says it still cannot be confirmed',
  ],
  'schedule-reopened-two': [
    'Messages, with another begun',
    'Two rows, each by its own title or opening words',
  ],
  'schedule-reopened-no-access': [
    'Messages, and access is gone',
    'The refusal, with no row and nothing of the message',
  ],
  'slow-send': [
    'Send, a slow answer, still open',
    'Press Send: Waiting for confirmation… for nine seconds, then Sending in 10… with Cancel',
  ],
  'slow-send-sending': [
    'Send, a slow answer, too late to cancel',
    'Press Send: fourteen seconds, then straight to Sending…, never a number or Cancel',
  ],
  'slow-send-sent': [
    'Send, a slow answer, already sent',
    'Press Send: fourteen seconds, then the sent message, never a number or Cancel',
  ],
  'slow-send-unread': [
    'Send, a slow answer, outcome not read',
    'Press Send: fourteen seconds, then it can no longer be cancelled; Check status finds it sent',
  ],
  'slow-check': [
    'A slow Check status, still open',
    'Press Check status: nine seconds, then Sending in 3… with Cancel until zero',
  ],
  'slow-check-sending': [
    'A slow Check status, too late to cancel',
    'Press Check status: fourteen seconds, then straight to Sending…',
  ],
  'slow-check-sent': [
    'A slow Check status, already sent',
    'Press Check status: fourteen seconds, then the sent message',
  ],
  'slow-check-unread': [
    'A slow Check status, outcome not read',
    'Press Check status: fourteen seconds, then it can no longer be cancelled; the next finds it sent',
  ],
  'slow-unread-reopened': [
    'Messages, too late to cancel and not read',
    'The app was closed and opened; its row says so and opens the check, which finds it sent',
  ],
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
  const again = Object.entries(DRAWN_AGAIN).find(([key]) => key === state)?.[1];
  const there = Object.entries(DRAWN_THERE).find(([key]) => key === state)?.[1];
  const drawn = again == null ? `board ${Number(board)}` : `boards ${Number(board)} and ${again}`;
  const where = there == null ? null : `on a guest’s page, ${there}`;

  return {
    title,
    what: board != null ? `${what} (${drawn})` : where == null ? what : `${what} (${where})`,
    href: stateHref(state),
  };
});
