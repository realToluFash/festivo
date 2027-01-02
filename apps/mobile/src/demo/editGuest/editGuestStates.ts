import type { GuestDetails } from '@soirely/api-client';
import { NO_NEEDS } from '@soirely/domain';

import type { FormField, GuestDraft } from '../addGuest/guestFormRules.ts';
import { GROUPS } from '../guestList/guestListSample.ts';
import { EMEKA } from '../guestPage/guestPageSample.ts';
import { type PageStart, pageOf } from '../guestPage/guestPageStates.ts';
import type { Compared, Side } from './editGuestRules.ts';

type Changes = (guest: GuestDetails) => GuestDetails;
type Typed = (guest: GuestDraft) => GuestDraft;

export interface EditStart {
  /** What this host has typed. */
  mine: Typed;
  /** The guest as this form read them, where somebody has changed them since and Save has found it. */
  before: Typed | null;
  chosen: Partial<Record<Compared, Side>>;
  trouble: 'offline' | 'notSaved' | null;
  discards: boolean;
  cursor: FormField | null;
  card: 'needs' | null;
  /** What somebody else saves before each press of Save, in turn. */
  arrives: readonly Changes[];
  /** How many presses of Save fail. */
  fails: number;
}

export const PLAIN: EditStart = {
  mine: (guest) => guest,
  before: null,
  chosen: {},
  trouble: null,
  discards: false,
  cursor: null,
  card: null,
  arrives: [],
  fails: 0,
};

const THEIR_EMAIL = 'dr.nwosu@example.com';
const THEIR_NUMBER = '+442079460888';

const typed =
  (change: Partial<GuestDraft>): Typed =>
  (guest) => ({ ...guest, ...change });
const needing =
  (change: Partial<GuestDraft['needs']>): Typed =>
  (guest) => ({ ...guest, needs: { ...guest.needs, ...change } });
const named =
  (name: string): Typed =>
  (guest) => ({
    ...guest,
    companions: {
      ...guest.companions,
      items: guest.companions.items.map((one, at) => (at === 0 ? { ...one, name } : one)),
    },
  });
const all =
  (...changes: readonly Typed[]): Typed =>
  (guest) =>
    changes.reduce((next, change) => change(next), guest);

const groupOf = (name: string) => ({ group: { id: name, name } });
const regrouped: Changes = (guest) => ({ ...guest, ...groupOf(GROUPS.groom) });
const reached: Changes = (guest) => ({ ...guest, email: THEIR_EMAIL, mobile: THEIR_NUMBER });
const readdressed: Changes = (guest) => ({ ...guest, email: 'emeka@nwosu.example.com' });
const noEmail: Changes = (guest) => ({ ...guest, email: null });
const noting: Changes = (guest) => ({
  ...guest,
  needs: {
    ...(guest.needs ?? NO_NEEDS),
    allergies: ['milk', 'eggs'],
    diet: [],
    access: [],
    otherAllergy: null,
    otherDiet: null,
    otherAccess: null,
    note: 'Sits near the door.',
  },
  companions: guest.companions.map((one, at) =>
    at === 0 ? { ...one, fullName: 'Adanna Eze' } : one,
  ),
});

const MINE = typed({ greetAs: 'Emeka', group: GROUPS.bride });
const MY_CONTACTS = typed({
  fullName: 'Dr Chukwuemeka Nwosu',
  email: 'emeka.n@example.com',
  number: '020 7946 0321',
});
const READ = typed({ greetAs: '', group: null });
const READ_CONTACTS = typed({ email: 'emeka.nwosu@example.com', number: '020 7946 0123' });

interface EditState {
  title: string;
  what: string;
  page: PageStart;
}

function at(
  title: string,
  what: string,
  edit: Partial<EditStart>,
  page: Partial<PageStart> = {},
): EditState {
  return {
    title,
    what,
    page: pageOf(EMEKA, { over: 'edit', edit: { ...PLAIN, ...edit }, ...page }),
  };
}

const contacts = (edit: Partial<EditStart> = {}) => ({
  before: READ_CONTACTS,
  mine: MY_CONTACTS,
  ...edit,
});

export const STARTS = {
  open: at('Edit guest', 'The form as Edit opens it. Save with nothing changed closes it', {}),
  offline: at(
    'A save refused offline',
    'Nothing was saved and the form keeps what was typed. Try again brings the connection back; Save is then pressed again (board 23)',
    { mine: MINE, trouble: 'offline' },
    { offlineAsOf: '09:36' },
  ),
  'try-offline': at(
    'Saving offline',
    'The same, from the press of Save',
    { mine: MINE },
    { offlineAsOf: '09:36' },
  ),
  conflict: at(
    'Changed by someone else',
    'Greet as and Group were changed by both. Each has their version under it, and Save waits for both (board 24)',
    { before: READ, mine: MINE },
    { told: regrouped },
  ),
  'one-chosen': at(
    'Changed by someone else: one field chosen',
    'Their Group is in the form, and Change asks again. Save still waits for Greet as',
    { before: READ, mine: MINE, chosen: { group: 'theirs' } },
    { told: regrouped },
  ),
  chosen: at(
    'Changed by someone else: every field chosen',
    'Your Greet as and their Group. Save is ready, and nothing is saved until it is pressed',
    { before: READ, mine: MINE, chosen: { greetAs: 'mine', group: 'theirs' } },
    { told: regrouped },
  ),
  'try-conflict': at(
    'Two hosts at once',
    'Save finds their Email address and Mobile number. Full name was changed here alone, so it is not asked about. Choose each and save: the guest’s page shows what was kept',
    { mine: MY_CONTACTS, arrives: [reached] },
  ),
  contacts: at(
    'Email address and Mobile number',
    'The same once Save has found them, with the card in view',
    contacts({ cursor: 'email' }),
    { told: reached },
  ),
  cleared: at(
    'They cleared a field',
    'Their Email address is said to be empty. Use this clears that field alone',
    contacts({ mine: typed({ email: 'emeka.n@example.com' }) }),
    { told: noEmail },
  ),
  needs: at(
    'Needs, companions and the private note',
    'Each list of needs is a field of its own, and the companions are one',
    {
      before: all(needing(NO_NEEDS), named('Adanna Nwosu')),
      mine: all(
        needing({ allergies: ['peanuts'], note: 'Arrives after the ceremony.' }),
        named('Adanna Nwosu-Eze'),
      ),
      card: 'needs',
    },
    { told: noting },
  ),
  again: at(
    'Changed again before the next save',
    'Every field is chosen; Save finds a newer Email address and asks about that one alone',
    contacts({ chosen: { email: 'mine', mobile: 'mine' }, arrives: [readdressed] }),
    { told: reached },
  ),
  'nothing-clashes': at(
    'Their changes and yours do not clash',
    'They changed Group and you changed Greet as. Both are in the form with nothing to choose, and Save is pressed again',
    { before: typed({ group: null }), mine: typed({ greetAs: 'Emeka' }) },
    { told: regrouped },
  ),
  'not-saved': at(
    'A save that failed',
    'What was typed and chosen stays. Save works the next time',
    contacts({ chosen: { email: 'theirs', mobile: 'mine' }, trouble: 'notSaved' }),
    { told: reached },
  ),
  'never-saved': at(
    'Removed, or no longer yours to edit',
    'The app’s own refusal, each time Save is pressed. Nothing is saved',
    { mine: MINE, fails: Infinity },
  ),
  discard: at('Discard your changes?', 'Cancel with something typed asks first', {
    mine: MINE,
    discards: true,
  }),
} as const satisfies Record<string, EditState>;

export type StateKey = keyof typeof STARTS;
export const STATE_KEYS = Object.keys(STARTS) as StateKey[];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'conflict';
}

export function stateHref(state: StateKey): string {
  return `/demo/edit-guest?state=${state}`;
}

export const EDIT_GUEST_BOARDS = STATE_KEYS.map((key) => ({
  title: STARTS[key].title,
  what: STARTS[key].what,
  href: stateHref(key),
}));
