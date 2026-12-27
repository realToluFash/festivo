export interface RequiredFieldsBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-190500's states: each form at its top, refused, then filled; run them on a phone and an iPad both ways up. */
export const REQUIRED_FIELDS_BOARDS: readonly RequiredFieldsBoard[] = [
  {
    title: 'Required fields',
    what: 'The page the two forms open from, with the rule the mark follows',
    href: '/demo/required-fields',
  },
  {
    title: 'New event · before a save',
    what: 'Required on Event name, Type, Starts, Ends and Currency; Time zone and the lone Host 1 carry none; no summary',
    href: '/demo/required-fields?form=newEvent',
  },
  {
    title: 'New event · Create refused',
    what: '4 required fields are missing: Event name, Type, Starts, Ends, at the top; Create event still there',
    href: '/demo/required-fields?form=newEvent&state=refused',
  },
  {
    title: 'New event · filled after a refusal',
    what: 'The summary gone, the venue left empty, Create event goes through',
    href: '/demo/required-fields?form=newEvent&state=filled',
  },
  {
    title: 'Add guest · before a save',
    what: 'Required on Full name only; Greet as, Email, Mobile, Language and companions carry no pill',
    href: '/demo/required-fields?form=addGuest',
  },
  {
    title: 'Add guest · Add refused',
    what: '1 required field is missing: Full name, with the typed email kept',
    href: '/demo/required-fields?form=addGuest&state=refused',
  },
  {
    title: 'Add guest · filled after a refusal',
    what: 'The summary gone; an email like bimpe@gmail is still refused by its own check',
    href: '/demo/required-fields?form=addGuest&state=filled',
  },
];

/** sc-190501's states, on the same two forms: where focus goes on a refusal, and how each kind of error clears. */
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
