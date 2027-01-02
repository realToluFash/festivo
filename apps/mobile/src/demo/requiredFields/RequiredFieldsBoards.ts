export interface RequiredFieldsBoard {
  title: string;
  what: string;
  href: string;
}

export const NEW_EVENT_LINK = '/demo/new-event';
export const ADD_GUEST_LINK = '/demo/add-guest';

/** sc-190500's states, on the uplift's own forms; run them on a phone and an iPad both ways up. */
export const REQUIRED_FIELDS_BOARDS: readonly RequiredFieldsBoard[] = [
  {
    title: 'Required fields',
    what: 'The page the two forms open from, with the rule the mark follows',
    href: '/demo/required-fields',
  },
  {
    title: 'New event · before a save',
    what: 'Required on Event name, Type, Starts, Ends, Time zone and Currency; no summary',
    href: NEW_EVENT_LINK,
  },
  {
    title: 'New event · four missing',
    what: 'Event name, Type, Starts, Ends; type a name and the summary counts three',
    href: `${NEW_EVENT_LINK}?state=refused-four`,
  },
  {
    title: 'New event · only Ends missing, from lower down',
    what: 'Press Create event: Ends comes whole into sight, and the summary with it where both fit',
    href: `${NEW_EVENT_LINK}?state=ends-missing`,
  },
  {
    title: 'New event · Ends and Host 2 missing',
    what: 'Ends first, as the page has them',
    href: `${NEW_EVENT_LINK}?state=refused-end-host`,
  },
  {
    title: 'New event · only Time zone missing',
    what: 'Press Create event: 1 required field is missing, Time zone, and “Choose a time zone from the list.” under it; choosing one clears both, and Required stays',
    href: `${NEW_EVENT_LINK}?state=zone-missing`,
  },
  {
    title: 'New event · filled in',
    what: 'Ready to create. At 375 × 667 and the largest text, clear the name and press Create event: with the keys up it moves to the end of the form',
    href: `${NEW_EVENT_LINK}?state=filled`,
  },
  {
    title: 'Add guest · before a save',
    what: 'Required on Full name only; tick Other under Allergies, Diet or Access and the field it opens has it too, until Other is unticked. A companion’s sheet does the same',
    href: ADD_GUEST_LINK,
  },
  {
    title: 'Add guest · refused',
    what: '1 required field is missing: Full name',
    href: `${ADD_GUEST_LINK}?state=noName`,
  },
  {
    title: 'Add guest · Other allergy ticked',
    what: 'Required on Which allergy? as well as Full name; no summary',
    href: `${ADD_GUEST_LINK}?state=otherTicked`,
  },
  {
    title: 'Add guest · blank Other allergy refused',
    what: '1 required field is missing: Allergies › Other allergy, with “Say which” under Which allergy?; typing in it clears both, and Required stays',
    href: `${ADD_GUEST_LINK}?state=allergyRefused`,
  },
];

/** sc-190501's states, on the two forms as they were before the uplift: where focus goes on a refusal, and how each kind of error clears. */
export const FORM_ERRORS_BOARDS: readonly RequiredFieldsBoard[] = [
  {
    title: 'New event · refused text field, keys up',
    what: 'Leave Event name and Type blank, type in Venue name, press Create event: Event name takes the caret and the keys, its line in view',
    href: '/demo/required-fields?form=newEvent',
  },
  {
    title: 'New event · refused closed picker',
    what: 'Name the event, leave Type unset, press Create event with the keys up or down: the keys close, Type stays closed, its red edge drawn 2 pt for focus, with its line in view',
    href: '/demo/required-fields?form=newEvent',
  },
  {
    title: 'New event · one put right, one still refused',
    what: 'Event name filled after a refusal: its line has gone; Type, Starts and Ends keep theirs, and the summary counts three',
    href: '/demo/required-fields?form=newEvent&state=oneFixed',
  },
  {
    title: 'New event · only Ends missing, from lower down',
    what: 'On a phone in portrait, scroll to Time zone and press Create event: the Ends Date box takes focus on its red edge with its line in view, and the summary, 1 required field is missing: Ends, stays at the top',
    href: '/demo/required-fields?form=newEvent&state=endsMissing',
  },
  {
    title: 'New event · Ends already in view',
    what: 'Scroll until Ends sits wholly in view and press Create event: the form holds its scroll and the Date box takes focus on its red edge',
    href: '/demo/required-fields?form=newEvent&state=endsMissing',
  },
  {
    title: 'Add guest · summary and field fit together',
    what: 'Add a companion, scroll past Full name and press Add guest with it blank: the summary and Full name both come wholly into view, with the caret in Full name',
    href: '/demo/required-fields?form=addGuest',
  },
  {
    title: 'Add guest · wrong email after leaving it',
    what: 'bimpe@gmail: the shape line stays while it is edited, and clears on leaving it right or empty',
    href: '/demo/required-fields?form=addGuest&state=badEmail',
  },
  {
    title: 'Add guest · server refusal on Mobile number',
    what: 'The server’s line stays while Greet as is edited or the field is left unchanged, and clears on the first change to the number',
    href: '/demo/required-fields?form=addGuest&state=serverRefused',
  },
];
