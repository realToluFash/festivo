import type { HoldState, MakeState, PeopleDoorState } from './DoorCodeModel.ts';
import type { RedeemState } from './RedeemModel.ts';

/** People's own states the door code shares, named in access-a-spec.md §5. */
type Shared = 'loading' | 'failed' | 'readOnly';

const PEOPLE: Record<PeopleDoorState | Shared, readonly [string, string]> = {
  'code-none': ['People · no code yet', 'The card offers Make a door code'],
  code: ['People · the code working', 'Q7KM 4XP2, 14 of 30, Show the code'],
  'code-two': ['People · two codes', 'A card each, 21 on the event'],
  'code-full': ['People · full', 'The Cloakroom code at 5 of 5, its five listed'],
  'code-stopped': ['People · stopped', '14 people came in and keep their access'],
  'code-expired': ['People · expired', 'Ended at 15:00, its step a new code'],
  'code-made': ['People · made', 'The new card, Door code made.'],
  loading: ['People · loading, People’s own', 'Ire Events’s sample, as People built it'],
  failed: ['People · failed, People’s own', 'Try again loads again'],
  readOnly: ['People · read only, People’s own', 'No card, no Add, nothing opens'],
  'code-person': ['People · João’s sheet', 'Joined with the door code, Lead off'],
  'code-remove': ['People · remove João?', 'Their access ends on their next request.'],
  'code-removing': ['People · removing', 'Removing… held, then he is off'],
  'code-removed': ['People · removed', 'The toast, 17 on the event'],
  'code-shift': ['People · a code naming a shift (sc-234)', 'Waiter · Saturday 18:00 to 01:00'],
  'code-shift-full': ['People · its shift full (sc-234)', 'Shift full, nobody new put on it'],
  'code-shift-over': ['People · its shift over (sc-234)', 'Shift over, the code still works'],
  new_code_shift_kept: [
    'People · make a new code, shift kept (sc-234)',
    'Waiter picked, Can work the floor locked',
  ],
};

const MAKING: Record<MakeState, readonly [string, string]> = {
  open: ['Making · a new door code', 'Can view first, How many with no default'],
  blank: ['Making · left blank', 'Enter how many people can use this code.'],
  malformed: ['Making · with 3000', 'Use a whole number from 1 to 500.'],
  ends: ['Making · ends earlier', 'The Ends sheet, a day and a time'],
  past: ['Making · an end that has passed', 'Choose a time that has not passed yet.'],
  making: ['Making · making', 'Making… held, then the card'],
  failed: ['Making · failed', 'The line at the top, and Try again'],
  refused: ['Making · refused at Can run the floor', 'sc-4002’s level_not_allowed_for_code'],
  'shift-list': ['Making · the shifts (sc-234)', 'No shift, then each with free places'],
  'shift-picked': ['Making · a shift picked (sc-234)', 'Their role set by the Waiter shift'],
  'shift-none': ['Making · no shift to offer (sc-234)', 'No shift has a place a code can fill'],
};

const HOLDING: Record<HoldState, readonly [string, string]> = {
  open: ['Show the code', 'The QR and the code, full screen'],
  counted: ['Show the code · someone joins', 'The count goes to 15, said once'],
  'new-ask': ['Show the code · make a new code?', 'Everyone already in stays'],
  new: ['Show the code · the new code', 'H3WD 9RN6, 0 of 30'],
  'stop-ask': ['Show the code · stop this code?', 'Nobody new can use it'],
  stopping: ['Show the code · stopping', 'Stopping… held, then Stopped'],
  'stop-failed': ['Show the code · stopping failed', 'The Ask stays with Try again'],
};

const JOINING: Record<RedeemState, readonly [string, string]> = {
  welcome: ['Joining · the welcome', 'Enter a door code under its choices'],
  camera: ['Joining · the camera', 'Its chip opens the app on the event'],
  enter: [
    'Joining · enter a door code',
    'Q7KM 4XP2, any case, spaces ignored; Privacy under Continue (sc-206779)',
  ],
  'signed-out': ['Joining · signed out', 'Signed out. above Enter a door code, empty'],
  'enter-blank': ['Joining · left blank', 'Enter the door code.'],
  'enter-short': ['Joining · too short', 'A door code is 8 letters and numbers.'],
  checking: ['Joining · checking', 'Continue turns, held, then the event'],
  refused: ['Joining · refused', 'One answer for wrong, expired or stopped'],
  'too-many': ['Joining · too many tries', 'Try again at 13:32'],
  name: ['Joining · the event, then a name only', 'As it was until sc-4235, by link only'],
  'name-blank': ['Joining · join, left blank', 'Enter your full name.'],
  joining: ['Joining · joining', 'Join turns to Joining…, held, then You’re in'],
  'name-used-up': ['Joining · used up', 'The one refusal above the name, kept'],
  event: [
    'Joining · a name and a number',
    'The 18+ box over Send code (sc-206778), Privacy under it (sc-206779)',
  ],
  'event-blank': ['Joining · send code, left blank', 'Name, number and the 18+ box each say so'],
  'event-short': ['Joining · a number too short', 'Too short for Portugal; the 18+ box ticked'],
  'event-adult-blank': [
    'Joining · 18+ not confirmed',
    'Name and number kept, nothing sent (sc-206778)',
  ],
  'event-adult-confirmed': ['Joining · 18+ confirmed', 'Send code goes to the code (sc-206778)'],
  sending: ['Joining · sending', 'Send code turns, held, then the code'],
  'join-as': ['Joining · already signed in', 'Join as Kemi Okafor'],
  'join-as-stopped': [
    'Joining · signed in, the code stopped before Join as',
    'Press Join as: the one refusal above it, nobody added (sc-209382)',
  ],
  'join-as-refused': [
    'Joining · signed in, Join as refused',
    'That code does not work, over Join as and Sign out (sc-209382)',
  ],
  member: ['Joining · already a member', 'Open Events, no grant'],
  code: ['Joining · check WhatsApp', 'The phone step; back from it, the 18+ box is clear'],
  'code-texted': ['Joining · texted instead', 'Check your messages'],
  'code-wrong': ['Joining · a wrong code', 'Shakes once, the app’s words'],
  'code-expired': ['Joining · an expired code', 'Send a new code'],
  'code-exhausted': ['Joining · too many wrong tries', 'Send a new code'],
  'code-failed': ['Joining · it did not go', 'No connection; nothing lost'],
  'code-text-fails': [
    'Joining · texting it does not go',
    'Tap Text it to me instead: the text could not be sent (sc-146027)',
  ],
  'code-text-failed': [
    'Joining · texting it did not go',
    'The note under the buttons, until the next tap texts it (sc-146027)',
  ],
  'used-up': [
    'Joining · used up after the phone code',
    'The one refusal; the 18+ box is clear again',
  ],
  'event-keys': [
    'Joining · the keys up on Your name',
    'Your name and the number row both above Send code (sc-97734)',
  ],
  'event-keys-number': [
    'Joining · the keys up on Mobile number',
    'From Your name once the soft keys settle; both above Send code, or the number alone',
  ],
  'event-keys-refused': [
    'Joining · the keys up after a refusal',
    'That code does not work, with both fields when all three fit',
  ],
  'event-keys-failed': [
    'Joining · the keys up after it did not go',
    'Something went wrong on the way, with the fields',
  ],
  'event-keys-adult-blank': [
    'Joining · the keys up, 18+ not confirmed',
    'The box, its refusal and Send code all above the keys (sc-206778)',
  ],
  'code-second-number': [
    'Joining · an alternative number, the code',
    'Rita’s number is an alternative number',
  ],
  'second-number': ['Joining · an alternative number', 'Back to the name and number, both kept'],
  'code-two-factor': [
    'Joining · two-factor on, the phone code',
    '482913, then the authenticator’s 714302, then Join as Kemi Okafor (sc-209382)',
  ],
  'code-two-factor-stopped': [
    'Joining · two-factor on, the code stopped meanwhile',
    'The same two codes, then the one refusal in place of Join as (sc-209382)',
  ],
  'two-factor': [
    'Joining · the authenticator code',
    '714302 returns to the same door code; Back, to its name and number (sc-209382)',
  ],
  'two-factor-wrong': [
    'Joining · a wrong authenticator code',
    'The refusal under the boxes; 714302 still returns to Join as (sc-209382)',
  ],
  'two-factor-stopped': [
    'Joining · the authenticator code, the door code stopped',
    '714302 meets the one refusal (sc-209382)',
  ],
  'two-factor-refused': [
    'Joining · stopped during two-factor',
    'Enter a door code, the code kept and refused (sc-209382)',
  ],
  'code-provider-only': [
    'Joining · Google or Apple only, the code',
    'Bisi is in Ìrè Events, Google linked (sc-94849)',
  ],
  'code-provider-only-apple': [
    'Joining · Google or Apple only, the code, Apple',
    'Bisi has Apple linked',
  ],
  'code-provider-only-both': [
    'Joining · Google or Apple only, the code, both',
    'Bisi has both linked',
  ],
  'provider-only': ['Joining · Google or Apple only', 'After the right code: Continue with Google'],
  'provider-only-apple': [
    'Joining · Google or Apple only, Apple',
    'After the right code: Continue with Apple',
  ],
  'provider-only-both': [
    'Joining · Google or Apple only, both',
    'Each linked provider, in the app’s order',
  ],
  in: ['Joining · you’re in', 'Open the event'],
  'in-shift-full': ['Joining · you’re in, the shift full (sc-234)', 'The Door shift is full'],
  'in-shift-over': ['Joining · you’re in, the shift over (sc-234)', 'The Door shift has ended'],
  'event-in': ['Inside the event · can check guests in', 'Check guests in on its card'],
  'event-in-view': ['Inside the event · can view', 'The same card with no step'],
  'people-in': ['Inside the event · People', 'Read only, as João reads it'],
  'more-in': ['Inside the event · More', 'Your account and Sign out'],
};

function boards<S extends string>(
  table: Record<S, readonly [string, string]>,
  href: (state: S) => string,
): { title: string; what: string; href: string }[] {
  return (Object.keys(table) as S[]).map((state) => ({
    title: table[state][0],
    what: table[state][1],
    href: href(state),
  }));
}

/** The demo home's Door code group: every app state the spec names, deep-linked. */
export const DOOR_CODE_BOARDS = [
  ...boards(PEOPLE, (state) => `/demo/people?state=${state}`),
  ...boards(MAKING, (state) => `/demo/people?code=${state}`),
  ...boards(HOLDING, (state) => `/demo/people?show=${state}`),
  ...boards(JOINING, (state) => `/demo/redeem?state=${state}`),
];
