import {
  ALSO_ON,
  BOARD_OF,
  EVENT_FORMS_BOARD_OF,
  REDRAWN,
  type StateKey,
  STATE_KEYS,
  stateHref,
} from './automaticStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  messages: ['Messages', 'Each automatic message with its state, and the way in'],
  timeline: ['The timeline', 'Every send still to go, a card at each message’s first'],
  preview: ['What the guest receives', 'Reminders to answer, by email, and when it goes'],
  'preview-failed': ['The preview did not load', 'Try again reads it once more'],
  channels: ['Channels, Reminders to answer', 'Two paid options, each with its estimate'],
  'before-by-sms': ['Before you come by SMS', 'With its private links left out'],
  'before-by-email': ['Before you come by email', 'When, where and the guest’s table'],
  'channels-before': ['Channels, Before you come', 'One option for SMS and WhatsApp'],
  'turning-off': ['Turning one off', 'Every send it would cancel, and what stays on'],
  'turned-off': ['After it is turned off', 'No upcoming send, and nothing else changed'],
  'needs-a-date': ['Needs a reply-by date', 'The card has the way to set one'],
  'no-date-far-off': [
    'No reply-by date, the event far off',
    'Not sure yet is asked 14 days before',
  ],
  draft: ['In a draft', 'Off, as plain words; the preview is an example'],
  'view-only': ['View only', 'Whether each is on, with nothing to turn'],
  rules: ['Delivery rules', 'Under the words that open them'],
  'few-credits': ['Not enough credits', 'Named on the page, on its card and in its row'],
  'before-sent': ['After Before you come has gone', 'The event’s morning: the day replies closed'],
  meals: ['A meal date of its own', 'Two reasons on one day are counted once'],
  requested: ['A requested follow-up', 'On the day that guest asked for'],
  'requested-off': ['A requested follow-up, reminders off', 'It still goes'],
  'no-date-meals': ['No reply-by date, a meal reminder due', 'The switch stays'],
  'needs-a-date-text': ['Needs a date, and cannot set one', 'Said, with no button'],
  loading: ['Loading', 'Before the schedule has been read'],
  'preview-loading': ['The preview loading', 'When it goes is already there'],
  'example-no-send': ['An example, no send scheduled', 'With a sample name'],
  'example-nobody': ['An example, nobody due', 'A send is planned and nobody owes an answer'],
  'whatsapp-no-reply': ['WhatsApp, no reply yet', 'Three answers under the message'],
  'whatsapp-follow-up': ['WhatsApp, the follow-up', 'Two answers for a guest not sure yet'],
  'whatsapp-names': ['WhatsApp, names still owed', 'One button to the guest’s page'],
  'whatsapp-page': ['WhatsApp, page only', 'While the message with answers is not approved'],
  'before-by-whatsapp': ['Before you come by WhatsApp', 'To a guest who agreed to it'],
  'before-text-alone': ['Before you come, a text alone', 'One channel, so no tabs'],
  'channels-loading': ['Channels, estimates loading', 'Off cannot be turned on yet'],
  'channels-unavailable': ['Channels, no estimate', 'On can still be turned off'],
  'channels-zero': ['Channels, a calculated zero', 'No figure where nothing would be used'],
  'channels-before-loading': ['Channels, Before you come, loading', 'Its one option waits'],
  'channels-few-credits': ['Channels, not enough credits', 'The notice over the options'],
  'turning-off-before': ['Turning off Before you come', 'One send, and what stays on'],
  'turning-off-alone': ['Turning off, the other already off', 'Nothing is said to stay on'],
  'turning-off-requested': ['Turning off, a requested follow-up', 'The one that still goes'],
  'off-at-once': ['Nothing waiting, off at once', 'With no question, and the day replies closed'],
  'meals-with-replies': ['A course that closes with replies', 'Two reasons on one day'],
  'preview-sms': ['Reminders to answer by SMS', 'Its private links left out'],
  'preview-rules': ['The preview, delivery rules open', 'This message’s own paragraph'],
  'channels-not-saved': ['Channels, a save that failed', 'The next press goes through'],
  'switch-not-saved': ['A switch that did not save', 'The next press goes through'],
  'paid-not-saved': ['A paid change that did not save', 'Channels closed: its card says so'],
  'paid-not-saved-channels': [
    'A paid change that did not save, Channels open',
    'The next press goes through',
  ],
  'paid-not-saved-in-sight': [
    'A paid save fails with its card in sight',
    'After a moment, the timeline brings the line over the tabs',
  ],
  'paid-not-saved-scrolled-away': [
    'A paid save fails with its card out of sight',
    'After a moment, a brief notice; nothing moves',
  ],
  'paid-not-saved-on-messages': [
    'A paid save fails back on Messages',
    'After a moment, the same brief notice',
  ],
  'three-not-saved': ['Three paid changes that did not save', 'A line for each, on its own card'],
  'three-not-saved-channels': [
    'Three that did not save, Channels open',
    'Each switch as it is saved, and the next press goes through',
  ],
  'one-tried-again': ['One of the three tried again', 'Saved, and its line alone has gone'],
  'text-alone-texts-on': [
    'A guest only a text reaches, texts on',
    'Before you come goes to 63, that guest with them',
  ],
  'text-alone-texts-off': [
    'The same guest, texts off',
    'It goes to 62, wherever the figure is said',
  ],
  'whatsapp-tried-first': [
    'Three that did not save, WhatsApp tried first',
    'Its line has gone, and SMS would use fewer credits',
  ],
  'retry-on-its-way': [
    'A retry on its way',
    'For six seconds; the lines stay until it saves, and pressing does nothing',
  ],
  'retry-not-saved': [
    'A retry that fails again',
    'After six seconds Saving… goes and both lines stay (not drawn)',
  ],
  'two-still-not-saved': ['Two of the three still to try', 'Channels closed'],
  'paid-saves-slowly': [
    'Paid changes that save slowly',
    'Each takes six seconds and is lost the first time: close Channels, scroll or leave meanwhile (not drawn)',
  ],
  'not-saved-again': [
    'Offline: it fails again',
    'Every switch and every preview is refused, and nothing changes (not drawn)',
  ],
  'channels-not-allowed': [
    'Channels, not allowed',
    'The API’s own sentence, where a failed save is said (not drawn)',
  ],
  'not-allowed-and-not-saved': [
    'Two reasons on one card',
    'SMS may be tried again; WhatsApp, and both on Before you come, need permission (not drawn)',
  ],
  'switch-event-state': [
    'A switch the event no longer allows',
    'The API’s own sentence, on the card (not drawn)',
  ],
  'preview-in-french': [
    'A guest who reads French',
    'The message in their language, the screen in the host’s (not drawn)',
  ],
  'reply-by': ['Reply by, no day chosen', 'Opened from Set a reply-by date'],
  'reply-by-chosen': ['Reply by, a day chosen', 'What guests will read, and Save ready'],
  'reply-by-refused': ['Reply by, a day too late', 'The event’s first day is refused at the field'],
  'reply-by-now': ['Reply by, a day gone by', 'Replies would close now, so it asks first'],
  'reply-by-not-saved': ['Reply by, a save that failed', 'The next press goes through'],
  'reply-by-discard': ['Reply by, left with a change', 'Keep editing, or discard it'],
  'reply-by-saves-slowly': [
    'Reply by, a slow save',
    'Press Save: Saving… for four seconds, lost the first time',
  ],
  'reply-by-saved': ['Reply by, just saved', 'The timeline has its reminders back'],
  'reply-by-long-name': [
    'Reply by, a long event name',
    'Press Save, and read the page at the largest text (not drawn)',
  ],
  'closed-at-once': [
    'Replies closed at once',
    'The day they were closed, not the day that was chosen (not drawn)',
  ],
  'closed-view-only': [
    'Replies closed, view only',
    'The same line for a member who turns nothing (not drawn)',
  ],
  'reply-by-reopens': [
    'Replies opened again',
    'Press Save: a later date takes the line away (not drawn)',
  ],
  'closed-at-once-off': [
    'Replies closed at once, reminders off',
    'The same day whether they are on or off (not drawn)',
  ],
  'reply-by-reopens-off': [
    'Replies opened again, reminders off',
    'Press Save: the line goes, and reminders stay off (not drawn)',
  ],
  'before-sent-to-all': [
    'After it has reached everybody',
    'The same line, over Reached 66 of 66 (not drawn)',
  ],
  who: ['Who it reached', 'One guest with neither an email address nor a phone number'],
  'who-rule': ['Who it reached, When it goes', 'Its link goes to the rule at the page’s end'],
  'who-all': ['Who it reached, everyone', 'Nothing to press and nobody to resend to'],
  'who-filter': ['Who it reached, Filter', 'Five ways to show the list, each with its count'],
  'who-address-added': ['An address just added', 'Send to that guest again, or Not now'],
  'who-written': ['Who a written message reached', 'It opens on who is not reached: one bounced'],
  'who-not-now': ['After Not now', 'Review resend options stands under the list'],
  'who-sent-again': ['Sent to that guest again', 'In progress, and so far in the sum'],
  'who-not-sent': ['The send again did not go', 'Said under the two actions, which stay put'],
  'who-from-card': ['Opened from the timeline’s card', 'Back goes to Automatic messages'],
  'who-several': ['Several not reached', 'Two not confirmed and two with neither'],
  'who-told': ['Marked as told', 'By whom and when, with Undo'],
  'who-view-only': ['Who it reached, view only', 'Nothing to press, and who can send'],
  'who-long-name': ['A long name', 'Drawn at the first accessibility text size'],
  resend: ['The resend review', 'Who gets it, who still cannot, and the cost'],
  'resend-by-email': ['The review, SMS unticked', 'Send and Change it stay where they were'],
  'resend-long-name': ['The review, a long name in it', 'The name wraps in the review'],
  'resend-long-name-by-email': ['A long name, SMS unticked', 'The buttons still have not moved'],
  'resend-people-changed': ['The people changed as it was sent', 'Nothing went: the card says who'],
  'resend-cost-changed': [
    'The cost changed as it was sent',
    'Nothing went: the card has both costs',
  ],
  'resend-both-changed': ['The people and the cost changed', 'One notice says both'],
  'resend-nobody': ['Nobody left who can be told', 'No Send: Change it leads to the fixes'],
  'resend-two-each': ['Two new, two no longer included', 'The most the card gives by name'],
  'resend-counted': ['Three no longer included', 'Counts, with View guest lists beside them'],
  'resend-lists': ['The guest lists', 'Both groups in full; Close goes back to the review'],
  'resend-five': [
    'A review of five guests',
    'Press Send: three leave, one comes, and Send stays where it was',
  ],
  'resend-one-guest': [
    'A resend to one guest, SMS held',
    'Only SMS reaches them, so it stays, and the card says why',
  ],
  'resend-email-alone': ['Email held, one guest', 'SMS is named as the way to switch'],
  'resend-sms-alone': ['SMS held, one guest', 'Email is named as the way to switch'],
  'resend-email-two': ['Email held, two guests', 'SMS is named, and nothing is charged'],
  'resend-1250': ['1,250 texts', 'At the largest text the amount and its unit share a line'],
  'resend-12500': [
    '12,500 texts',
    'At the largest text on a 320 wide phone, the unit has a third line',
  ],
  'resend-no-credits': ['SMS ticked and nobody to text', 'No credits will be used'],
  'who-refuses': ['A send again that does not go', 'Press it; the next press goes (not drawn)'],
  'resend-people-change': [
    'The people change during the last check',
    'Press Send: nothing goes, and the next press does (not drawn)',
  ],
  'resend-cost-changes': [
    'The cost changes during the last check',
    'Press Send: nothing goes, and the next press does (not drawn)',
  ],
  'resend-both-change': [
    'Both change during the last check',
    'Press Send: nothing goes, and the next press does (not drawn)',
  ],
  'resend-nobody-left': [
    'Nobody is left after the last check',
    'Press Send: nothing goes, and Send is gone (not drawn)',
  ],
  'resend-two-change': [
    'Two and two change during the last check',
    'Press Send: the total stays at two, and nothing goes (not drawn)',
  ],
  'resend-other-channel': [
    'Nobody left by email alone',
    'The channels stay: tick SMS and Send is back (not drawn)',
  ],
  'resend-same-count': [
    'One guest in place of another',
    'Press Send: still one person, and nothing goes (not drawn)',
  ],
  'resend-unbroken-name': ['A name with nowhere to break', '47 letters on the To line (not drawn)'],
};

export interface AutomaticBoard {
  title: string;
  what: string;
  href: string;
}

export const AUTOMATIC_BOARDS: readonly AutomaticBoard[] = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];
  const board = BOARD_OF[state];
  const forms = EVENT_FORMS_BOARD_OF[state];
  const boards = [String(Number(board)), REDRAWN[state], ...(ALSO_ON[state] ?? [])].filter(
    (one) => one != null,
  );
  const drawn =
    boards.length === 1
      ? `board ${boards[0]}`
      : `boards ${boards.slice(0, -1).join(', ')} and ${boards.at(-1)}`;

  return {
    title,
    what:
      forms != null
        ? `${what} (Event forms, ${forms})`
        : board == null
          ? what
          : `${what} (${drawn})`,
    href: stateHref(state),
  };
});
