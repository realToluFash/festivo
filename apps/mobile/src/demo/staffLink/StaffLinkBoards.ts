import type { LinkStateName } from './StaffLinkModel.ts';
import { MESSAGES_STOPPED, type TextStateName } from './StaffTextModel.ts';

const LEAD: Record<LinkStateName, readonly [string, string]> = {
  none: ['No link yet', 'Share link first, then Copy link; nothing issued until one is pressed'],
  asking: ['Back from the share sheet', 'Did you send it to Ada? Mark as sent or Not yet'],
  shared: ['Shared', 'Shared by Amara Nwosu, not marked as sent; Mark as sent offered'],
  copied: ['Copied', 'Link copied. said; Mark as sent offered'],
  sent: ['Link sent', 'Marked as sent by Amara Nwosu · 18:44'],
  opened: ['Link opened', 'Opened 19:05; Replace link offered'],
  notIssued: ['No link issued', 'That did not work. Try again in a moment. The status kept'],
  refused: [
    'Copy link, the clipboard refused',
    'The link in a read-only field to copy by hand; Copied kept',
  ],
  replaceAsk: ['Replace link, the question', 'A bottom sheet on a phone, docked on its side'],
  replaced: ['Replace link, replaced', 'Back to No link yet; the next Share gives a new one'],
  noMobile: ['No mobile number', 'Ada Nnaji: Add a mobile number to send a link; no actions'],
  erased: [
    'After the erasure',
    'Contact details removed after the event; nothing to share or copy',
  ],
  readOnly: [
    'Without staff.manage',
    'Link sent and its line; no Share, Copy, Mark as sent or Replace',
  ],
  removed: [
    'Removed while open',
    'No longer on the staff, no actions; Roster returns without them',
  ],
};

export const STAFF_LINK_BOARDS = (Object.keys(LEAD) as LinkStateName[]).map((state) => ({
  state,
  title: `Staff link · ${LEAD[state][0]}`,
  what: LEAD[state][1],
  href: `/demo/staff-link?state=${state}`,
}));

const TEXT: Record<TextStateName, readonly [string, string]> = {
  smsOn: ['Text the link', 'Once SMS is in: Text the link first, then Share link and Copy link'],
  textCheck: [
    'Text the link, the check',
    'This text uses 9 credits. Credits after sending: 1,491.',
  ],
  textCheckShort: [
    'The check with no credits',
    '1 SMS message will wait for credits. Credits cannot be added in the app.',
  ],
  textCheckQuiet: ['The check at 22:40', 'The text to 1 person waits until 09:00, their time.'],
  textNotSent: ['Not sent', 'That did not work. Try again in a moment. in the check; status kept'],
  textSending: ['Sending text…', 'Until Twilio reports sent; Sending the link to Ada Obi.'],
  textSent: ['Link sent', 'Sent by Amara Nwosu · 19:12'],
  textOpened: ['Already opened', 'A new link went; it stays Link opened'],
  textHeld: ['Text held: no credits', 'Status kept; no Text the link; Share and Copy stay'],
  textWaits: ['Text waits until 09:00', 'Quiet hours, their time; no Text the link'],
  textUndelivered: ['Text not delivered', 'Back to No link yet with the time; Text the link back'],
  stopped: ['Stopped texts', 'In Text the link’s place; Share and Copy stay'],
  noCredits: ['No credits', 'The text held; Copy link worked'],
  smsReadOnly: ['Texting, without staff.manage', 'No Text the link'],
};

export const STAFF_TEXT_BOARDS = (Object.keys(TEXT) as TextStateName[]).map((state) => ({
  state,
  title: `Staff link · ${TEXT[state][0]}`,
  what: TEXT[state][1],
  href: `/demo/staff-link?state=${state}`,
}));

export const STAFF_STOP_BOARDS = [
  {
    title: 'Staff link · Messages stopped by Soirely',
    what: 'Messages are stopped above Text the link; it refuses, and Share link and Copy link still work',
    href: `/demo/staff-link?state=${MESSAGES_STOPPED}`,
  },
];

const ROSTER: readonly (readonly [string, string, string])[] = [
  ['Populated', 'Twelve people in shift order, every status a mark with its word', 'populated'],
  ['Loading', 'The roster’s rows as a skeleton', 'loading'],
  ['Cannot load', 'Says so with Try again, never an empty roster', 'failed'],
  ['Empty', 'Nobody on the staff yet; no Add a person', 'empty'],
  [
    'Without staff.manage',
    'The list and each status; a person’s screen has no actions',
    'readOnly',
  ],
  ['A change on the web', 'Amina Yusuf’s Copied reads Link sent within 10 seconds', 'live'],
  ['After the erasure', 'Every Link reads Contact details removed after the event', 'erased'],
  ['Without staff.read', 'More, or the event’s menu, has no Staff', 'noRead'],
  ['Text links to 5', 'Once SMS is in: the button at the head of the list', 'smsOn'],
  [
    'Text links to 5, the check',
    'Texts use 45 credits. Credits after sending: 1,455.',
    'bulkCheck',
  ],
  ['The check, short of credits', '3 SMS messages will wait for credits', 'bulkCheckShort'],
  ['Short, without billing.manage', 'Ask an owner', 'bulkCheckAsk'],
  ['The check at 22:40', 'Texts to 5 people wait until 09:00, their time.', 'bulkCheckQuiet'],
  ['Sending', 'Sending to 5 people. 1 has no mobile number.', 'bulkSending'],
  ['Sent', 'Twilio reported each sent: five read Link sent', 'bulkResult'],
  ['Part held', 'Sending to 2 people. 1 has no mobile number. 3 held: no credits.', 'bulkHeld'],
  ['All waiting', '1 has no mobile number. 5 wait until 09:00, their time.', 'bulkQuiet'],
  ['Everyone sent one', 'Text links to {n} is hidden at 0 (AC)', 'bulkNone'],
  ['One to text, one waiting', 'Text links to 1, and no summary under it', 'pendingMixed'],
  [
    'Stopped texts, and nobody else owed',
    'Chinedu still owed a link: neither summary',
    'stoppedOwed',
  ],
  ['Nobody has a mobile number', 'Neither the button nor a summary', 'noMobiles'],
  ['Nobody on the staff, texting on', 'Neither the button nor a summary', 'smsEmpty'],
  ['Stopped texts', 'Chinedu reads Stopped texts; Text links to 4', 'stopped'],
  ['Texting, without staff.manage', 'No Text links to {n}', 'smsReadOnly'],
];

export const STAFF_ROSTER_BOARDS = ROSTER.map(([title, what, state]) => ({
  title: `Staff · ${title}`,
  what,
  href: `/demo/events/evt-wed-4?area=staff&staff=${state}`,
}));

const STAFF_AT = '/demo/events/evt-wed-4?area=staff';

/** sc-198028: on a phone, ‹ Overview, Assistant and the bell stay fixed, and the Staff title scrolls with everything under it. */
export const STAFF_TOP_BOARDS = [
  {
    title: 'Staff top · populated, several shifts',
    what: '‹ Overview, Assistant and the bell stay; the Staff title, the event’s row, the notices, Hours, Who’s here and the Roster scroll together. At 320 dp with large text Assistant takes its own row, and both rows stay',
    href: `${STAFF_AT}&staff=smsOn&shift=several_shifts`,
  },
  {
    title: 'Staff top · in French',
    what: 'The same, its top row in French: ‹ Aperçu falls to ‹ Retour where it will not sit whole',
    href: `${STAFF_AT}&staff=smsOn&shift=several_shifts&lang=fr`,
  },
  {
    title: 'Staff top · empty',
    what: 'Nobody on the staff yet, under the same fixed top',
    href: `${STAFF_AT}&staff=empty`,
  },
  {
    title: 'Staff top · cannot load',
    what: 'The roster says so with Try again, under the same fixed top',
    href: `${STAFF_AT}&staff=failed`,
  },
];
