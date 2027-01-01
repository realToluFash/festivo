import { STATE_KEYS, type StateKey, stateHref } from './guestPageStates.ts';

export interface GuestPageBoard {
  title: string;
  what: string;
  href: string;
}

const BOARDS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  top: [
    'A guest: the top of the page',
    'Inês Duarte is coming. … opens every action, Back goes to the list where it was (board 1). At the accessibility sizes on a phone the initials stand over the name (screen 18)',
  ],
  'further-down': [
    'Further down',
    'The rest of the page; Close and Actions stay on an iPad on its side (board 2)',
  ],
  menu: ['The menu open', 'Edit, Record a reply, and the invitation link (board 3)'],
  'no-reply': ['No reply yet', 'Record a reply is the one step under the name (board 4)'],
  'no-reply-menu': [
    'No reply yet, the menu open',
    'Every action a guest with no reply has (board 5)',
  ],
  'from-companion': [
    'Opened from a companion',
    'Adanna Nwosu’s row opened the page, so hers is marked until it is left (board 6)',
  ],
  'from-another-companion': [
    'Opened from another companion',
    'A companion with no name yet, and each person’s needs under their name (board 7)',
  ],
  'not-invited': [
    'Not yet invited',
    'Mark as invited is the step; nothing recorded but a date (board 8)',
  ],
  'not-sure': ['Not sure yet, a long name', 'What they were asked to reply by (board 9)'],
  'link-reported': ['Their link was reported', 'The notice carries Replace link… (board 10)'],
  'replace-link': [
    'Replace link asks first',
    'Then the sheet that offers to send the new one (board 11, screen 32)',
  ],
  'link-replaced': [
    'After the link is replaced',
    'Said in Invitation, with the old link’s end (board 12, screen 36)',
  ],
  'replies-closed': [
    'Replies have closed',
    'The notice lets this guest send their first reply (board 13)',
  ],
  'reply-reopened': ['Reply reopened', 'Who reopened it, and Record a reply again (board 14)'],
  view: ['For a member who can view', 'No menu, no needs and no contact details (board 15)'],
  'message-only': [
    'For a member who can message only',
    'Send reminder alone in the menu (board 16)',
  ],
  loading: ['Loading', 'Stays loading here (board 17)'],
  'load-failed': ['Could not load', 'Try again loads the page (board 18)'],
  'not-found': ['No longer on the list', 'The one way on is back to the list (board 19)'],
  offline: [
    'Offline',
    'What was read at 09:36; every change is refused until Try again reads it (board 20)',
  ],
  saved: ['After a change', 'Saved, over the page (board 21)'],
  'not-saved': [
    'A change did not go through',
    'Mark as not invited was refused; the same action works the second time (board 22)',
  ],
  'not-saved-no-retry': [
    'A change did not go through, and cannot be tried again',
    'Soirely has since sent the invitation, so the menu has no Mark as not invited and the notice does not name it',
  ],
  paused: ['While the event is paused', 'No Record a reply and no link to copy (board 23)'],
  'larger-text': ['Larger text', 'Board 24'],
  'larger-text-long-name': ['Larger text, a long name', 'Board 25'],
  'larger-text-menu': ['Larger text, the menu open', 'As wide as the page (board 26)'],
  'reply-by-phone': ['A reply a host recorded', 'Who recorded it, and how they heard (board 28)'],
  'asked-again': ['Not sure yet, to be asked again', 'The day of the next request (board 28)'],
  'asked-again-sent': ['Not sure yet, asked again', 'The day they were asked again'],
  'not-asked-again': ['Not sure yet, and not asked again', 'Said in place of a day'],
  'email-not-delivered': ['The reply confirmation email was not delivered', 'Why, under its state'],
  'not-coming': ['Not coming', 'From the WhatsApp button (board 28)'],
  'closed-change': [
    'Replies closed, already answered',
    'The notice lets them change their reply (board 28)',
  ],
  household: ['Answered as a household', 'The invitation holder first (boards 29 and 30)'],
  seated: ['Seated', 'The table and seat, then its section and kind (board 29)'],
  'not-replaced': ['The link was not replaced', 'Replace link… works the second time (board 29)'],
  draft: ['In a draft event', 'Edit and Replace link alone (board 31)'],
  'closed-view': ['Replies closed, for a member who can view', 'Said, with nothing to press'],
  'record-reply': [
    'Record a reply',
    'Coming asks whether Adanna Nwosu comes too, straight under the reply (screen 38)',
  ],
  'mark-invited': ['Mark as invited', 'The app’s own sheet'],
  agree: ['Record their agreement to WhatsApp', 'The app’s own form'],
  tell: [
    'Send the new link',
    'The note’s help stands over its box, and stays in sight as it is typed in (screens 33 and 34)',
  ],
  'tell-left': [
    'After Not now',
    'The link is replaced, and nobody has the new one until it is sent (screen 35)',
  ],
  'not-replaced-offline': [
    'The link was not replaced, offline',
    'The band’s Try again reads the page and never replaces the link by itself (screen 37)',
  ],
  'link-kept': [
    'Read again: the old link still works',
    'The notice says where Replace link… is, and has nothing of its own to press (screen 186)',
  ],
  'link-kept-view': [
    'Read again: the old link still works, and you may now only view',
    'The status alone, with no menu, allergies or contact details (screen 187)',
  ],
  'link-changed': [
    'Read again: another link is in use',
    'The notice is gone and Invitation says when it was replaced (screen 188)',
  ],
  'link-kept-draft': [
    'Read again in a draft: the old link still works',
    'Replace link… is there in every phase, so the notice says where',
  ],
  'try-link-kept': [
    'Not replaced, offline: Try again fails once',
    'The second time it finds the old link in use (screens 37 and 186)',
  ],
  'try-link-kept-view': [
    'Not replaced, offline: Try again fails once, then you may only view',
    'The second time it finds the old link in use (screens 37 and 187)',
  ],
  'try-link-changed': [
    'Not replaced, offline: Try again fails once, then another link is in use',
    'The page goes to Invitation, where that is said (screens 37 and 188)',
  ],
  'record-answer-needed': [
    'Record a reply: coming, one answer needed',
    'A place that was only held starts without an answer (screens 39 and 43)',
  ],
  'record-all-answered': [
    'Record a reply: everybody answered',
    'The line under the bar says who a Save would record as coming (screens 40, 45 and 46)',
  ],
  'record-not-chosen': [
    'Record a reply: saved with nothing chosen',
    'Nothing is saved, and focus goes to the first question (screen 41)',
  ],
  'record-place-refused': [
    'Record a reply: saved with a place unanswered',
    'Its question and both its choices come into sight (screen 42)',
  ],
  'record-alone': ['Record a reply: a guest alone', 'Four presses, as before (screen 44)'],
  'record-place-unnamed': [
    'Record a reply: a place with no name',
    'Whose place it is stands on a line of its own over the question (screen 57)',
  ],
  'record-two-unnamed': [
    'Record a reply: two places with no name',
    'Told apart by their number, in the words and when they are read out',
  ],
  'record-household': [
    'Record a reply: a household',
    'Its ticks are as they were, and what a reply counts as is said after them',
  ],
  'record-they-replied': [
    'Record a reply: their own reply came first',
    'Save finds it and asks before it replaces theirs; Keep their reply changes nothing',
  ],
  'day-not-seated': [
    'On the day: coming, not seated yet',
    'The notice carries Record a reply, and nothing reopens (screen 53)',
  ],
  'day-seated': ['On the day: seated', 'The table and seat under their reply (screen 54)'],
  'day-no-reply': ['On the day: no reply', 'A seat is not owed yet, so no alert (screen 55)'],
  'day-not-coming': ['On the day: not coming', 'No seat line and no Seat row (screen 58)'],
  reminder: [
    'Send reminder: typing to one guest',
    'On an iPad’s side To is out of view and their name is under the title; upright To is in view (screens 169 and 170)',
  ],
  'reminder-long-name': [
    'Send reminder: a long name',
    'The whole name under the title, with their title (screen 171)',
  ],
  'reminder-long-message': [
    'Send reminder: a long message',
    'Upright too the page rests at Message title, with their name over it (screen 172)',
  ],
};

export const GUEST_PAGE_BOARDS: readonly GuestPageBoard[] = STATE_KEYS.map((key) => {
  const [title, what] = BOARDS[key];

  return { title, what, href: stateHref(key) };
});
