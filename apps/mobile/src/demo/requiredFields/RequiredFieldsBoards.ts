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
    what: 'Required on Event name, Type, Starts, Ends, Time zone and Currency; no Optional pills; no summary',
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
