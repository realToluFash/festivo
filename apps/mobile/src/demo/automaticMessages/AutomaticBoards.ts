import {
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
  const again = REDRAWN[state];
  const drawn = again == null ? `board ${Number(board)}` : `boards ${Number(board)} and ${again}`;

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
