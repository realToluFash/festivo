import type {
  RoomFeature,
  SeatingGuest,
  SeatingPlan,
  SeatingReply,
  SeatingTable,
} from '@soirely/api-client';
import { compareGuestNames } from '@soirely/domain';

import { GROUPS } from '../guestList/guestListSample.ts';
import { crowdName } from '../sampleNames.ts';
import type { DoorGuest } from './hereNow.ts';
import { type Rights, type SavedNeeds, settled, startedPlan } from './seatingRoomRules.ts';
import { type Adding, addTable } from './seatingRoomTables.ts';

const { bride: BS, groom: GS, work: WK, school: OS } = GROUPS;

export const GROUP_ORDER: readonly string[] = [BS, GS, WK, OS];
export const ALL_RIGHTS: Rights = { manageSeating: true, manageGuests: true };

interface Party {
  lead: string;
  group?: string;
  with?: readonly (string | null)[];
}

const SEATED_PARTIES: readonly Party[] = [
  { lead: 'Adaeze Okonkwo', group: BS, with: ['Tunde Bakare'] },
  { lead: 'Chief Emeka Okonkwo', group: BS, with: ['Ngozi Okonkwo'] },
  { lead: 'Alhaja Risikat Bakare', group: GS, with: ['Femi Bakare'] },
  { lead: 'Bola Adeyemi', group: GS },
  { lead: 'Chidi Nwankwo', group: BS },
  { lead: 'Ebele Okoro', group: BS },
  { lead: 'Dayo Tijani', group: GS, with: ['Lamide Tijani'] },
  { lead: 'Femi Ajose', group: GS },
  { lead: 'Hauwa Sani', group: WK },
  { lead: 'Ikechukwu Dike', group: BS },
  { lead: 'Josephine Appiah', group: OS },
  { lead: 'Nneka Okafor', group: BS },
  { lead: 'Dapo Olatunji', group: GS },
  { lead: 'Efua Asante', group: GS },
  { lead: 'Folasade Bello', group: GS },
  { lead: 'Gideon Addo', group: WK },
  { lead: 'Hadiza Umar', group: BS },
  { lead: 'Kojo Frimpong', group: OS },
  { lead: 'Lola Shittu', group: GS, with: ['Mercy Shittu'] },
  { lead: 'Samuel Boateng', group: WK, with: [null] },
  { lead: 'Abena Owusu', group: GS },
  { lead: 'Kwame Mensah', group: GS },
  { lead: 'Ngozi Eze', group: BS },
  { lead: 'Marta Silva', group: OS },
  { lead: 'Sophie Laurent', group: OS, with: ['Marc Laurent'] },
  { lead: 'Ifeoma Nwosu', group: BS },
  { lead: 'Abiodun Salako' },
  { lead: 'Funke Alabi', group: GS },
  { lead: 'Gbenga Ojo', group: GS },
  { lead: 'Habib Lawal', group: WK },
  { lead: 'Ireti Coker', group: GS },
  { lead: 'Jelani Okeke', group: BS },
  { lead: 'Kemi Adewale', group: GS },
  { lead: 'Lekan Popoola', group: WK },
  { lead: 'Nkechi Ibe', group: BS },
  { lead: 'Olu Martins', group: GS },
  { lead: 'Simi Dada', group: OS },
  { lead: 'Halima Yusuf', group: BS },
  { lead: 'Ikenna Umeh', group: BS, with: ['Chioma Umeh'] },
  { lead: 'Musa Yusuf', group: BS, with: ['Aisha Yusuf'] },
  { lead: 'Segun Adeleke', group: GS, with: ['Bisi Adeleke', null] },
  { lead: 'Jumoke Salako', group: GS },
  { lead: 'Kunle Aina', group: GS },
  { lead: 'Kelechi Obi', group: BS },
  { lead: 'Laila Rahman', group: BS },
];

const WAITING_PARTIES: readonly Party[] = [
  { lead: 'Adaora Nnamdi', group: BS },
  { lead: 'Adebayo Ogunlesi', group: WK, with: ['Funmi Ogunlesi'] },
  { lead: 'Alhaji Musa Bello', group: BS, with: [null] },
  { lead: 'Amaka Eze', group: BS },
  { lead: 'André Moreau', group: OS, with: ['Claire Moreau'] },
  { lead: 'Anjali Mehta', group: WK },
  { lead: 'Ayodele Fashola', group: GS },
  { lead: 'Ifeanyi Obi', group: GS },
  { lead: 'Imani Njoroge' },
  { lead: 'Inês Duarte', group: WK, with: ['Rui Duarte'] },
  { lead: 'Isabel Carvalho', group: OS },
  { lead: 'Jide Akintola', group: WK },
  { lead: 'João Almeida' },
  { lead: 'Kosi Nnamdi', group: BS },
  { lead: 'Kwabena Osei', group: GS },
  { lead: 'Morenike Balogun', group: GS, with: ['Deji Balogun'] },
  { lead: 'Nadine Keller', group: OS },
  { lead: 'Nkem Okafor', group: BS, with: ['Uju Okafor'] },
  { lead: 'Olamide Fashola', group: GS },
  { lead: 'Onyeka Eze', group: BS },
  { lead: 'Patience Quaye', group: GS },
  { lead: 'Peter Igwe', group: BS },
  { lead: 'Priya Nair', group: WK },
  { lead: 'Rotimi Sanni', group: GS },
  { lead: 'Ruth Nwachukwu', group: BS, with: ['Daniel Nwachukwu'] },
  { lead: 'Seyi Akinwale', group: GS },
  { lead: 'Stella Anya', group: BS },
  { lead: 'Temi Ogunleye', group: GS, with: [null] },
  { lead: 'Uche Mbah', group: BS },
  { lead: 'Zainab Bello', group: BS },
  { lead: 'Zoë Martin', group: WK, with: [null] },
];

export const NEEDS_LEAD = 'Chief Mrs Folasade Okonkwo-Williams';

const MAYBE: readonly Party[] = [
  { lead: 'Ayo Balogun', group: GS },
  { lead: NEEDS_LEAD, group: BS, with: [null] },
  { lead: 'Lucía Ortega', group: OS },
  { lead: 'Mireille Fontaine' },
  { lead: 'Segun Adebayo', group: GS },
  { lead: 'Wole Adeyinka', group: GS, with: ['Kemi Adeyinka'] },
  { lead: 'Yetunde Afolabi', group: BS, with: [null] },
];

const NO_REPLY: readonly Party[] = [
  { lead: 'Abimbola Lawal' },
  { lead: 'Bolanle Okeke', group: BS },
  { lead: 'Dr Emeka Nwosu', group: BS, with: ['Adanna Nwosu'] },
  { lead: 'Farid Mansour', group: WK },
  { lead: 'Fatima Sesay' },
  { lead: 'Femi Oyelaran', group: GS, with: [null] },
  { lead: 'Folarin Bankole', group: BS },
  { lead: 'Gabriel Santos', group: WK },
  { lead: 'Gideon Asante', group: GS },
  { lead: 'Giulia Conti', group: OS },
  { lead: 'Grace Achieng', group: WK, with: ['Peter Achieng'] },
  { lead: 'Habib Rahman' },
  { lead: 'Hassan Bakr', with: [null] },
  { lead: 'Helena Costa', group: WK },
  { lead: 'Hyun-woo Park', group: OS },
  { lead: 'Joaquín Ruiz', group: GS },
  { lead: 'Nadia Haddad' },
];

type Asked = Party & { reply: SeatingReply };

function guestsOf(parties: readonly Asked[]): SeatingGuest[] {
  const groupIds = new Map(Object.entries(GROUPS).map(([id, name]) => [name as string, id]));
  const ordered = [...parties].sort((a, b) =>
    compareGuestNames({ name: a.lead }, { name: b.lead }),
  );
  const guests: SeatingGuest[] = [];

  ordered.forEach((party, at) => {
    const leadId = `guest-${at + 1}`;
    [party.lead, ...(party.with ?? [])].forEach((fullName, nth) => {
      guests.push({
        id: nth === 0 ? leadId : `${leadId}.${nth}`,
        fullName,
        household: fullName == null ? party.lead : null,
        leadId: nth === 0 ? null : leadId,
        position: guests.length + 1,
        reply: party.reply,
        groupId: party.group == null ? null : (groupIds.get(party.group) ?? null),
        groupName: party.group ?? null,
        seat: null,
      });
    });
  });

  return guests;
}

const replying = (parties: readonly Party[], reply: SeatingReply): Asked[] =>
  parties.map((party) => ({ ...party, reply }));

export const GUESTS: readonly SeatingGuest[] = guestsOf([
  ...replying(SEATED_PARTIES, 'coming'),
  ...replying(WAITING_PARTIES, 'coming'),
  ...replying(MAYBE, 'maybe'),
  ...replying(NO_REPLY, 'noReply'),
]);

/** Throws on a name the sample does not have: a state that asks for one would otherwise open on nobody. */
export function guestId(name: string): string {
  const guest = GUESTS.find((one) => one.fullName === name);
  if (guest == null) throw new Error(`${name} is not in the seating sample`);

  return guest.id;
}

/** Who the door has let in on the day without a chair, and when: a walk-in and a guest who had said they were not coming too. */
const WALK_IN = 'Kemi Bassey';
const NOT_COMING = 'Tobi Adeoye';
export const HERE = { WALK_IN, NOT_COMING };

function atTheDoor(fullName: string, position: number, notComing: boolean): DoorGuest {
  return {
    id: `door-${position}`,
    fullName,
    household: null,
    leadId: null,
    position,
    reply: 'noReply',
    groupId: null,
    groupName: null,
    seat: null,
    notComing,
  };
}

const DOOR_GUESTS: Readonly<Record<string, DoorGuest>> = {
  [NOT_COMING]: atTheDoor(NOT_COMING, GUESTS.length + 1, true),
  [WALK_IN]: atTheDoor(WALK_IN, GUESTS.length + 2, false),
};

export function hereId(name: string): string {
  return DOOR_GUESTS[name]?.id ?? guestId(name);
}

/** The door lets somebody in, by a guest's id or the name of one of the two above. */
export function arrives(who: string, at: string) {
  const arrivedAt = `2026-11-05T${at}:00Z`;
  const one = DOOR_GUESTS[who];
  const id = one?.id ?? who;

  return (plan: SeatingPlan): SeatingPlan => ({
    ...plan,
    guests: (one == null || plan.guests.some((guest) => guest.id === id)
      ? plan.guests
      : [...plan.guests, one]
    ).map((guest) => (guest.id === id ? { ...guest, arrivedAt } : guest)),
  });
}

export function leavesAgain(who: string) {
  return (plan: SeatingPlan): SeatingPlan => ({
    ...plan,
    guests: plan.guests.map((guest) =>
      guest.id === hereId(who) ? { ...guest, arrivedAt: null } : guest,
    ),
  });
}

export function companionId(lead: string, nth = 1): string {
  return `${guestId(lead)}.${nth}`;
}

export const SAVED_NEEDS: SavedNeeds = {
  [guestId(NEEDS_LEAD)]: ['near_exit'],
  [companionId(NEEDS_LEAD)]: ['wheelchair_space'],
};

const held = (lead: string, nth = 1) => ({ lead, nth });
type Sitting = string | ReturnType<typeof held> | null;
type Sittings = Readonly<Record<string, readonly Sitting[]>>;

export const TOP = 'top';
export const table = (n: number) => `table-${n}`;

const SITTING: Sittings = {
  [TOP]: [
    'Adaeze Okonkwo',
    'Tunde Bakare',
    'Chief Emeka Okonkwo',
    'Ngozi Okonkwo',
    'Alhaja Risikat Bakare',
    'Femi Bakare',
  ],
  [table(1)]: [
    'Bola Adeyemi',
    'Chidi Nwankwo',
    'Ebele Okoro',
    'Dayo Tijani',
    'Lamide Tijani',
    'Femi Ajose',
    'Hauwa Sani',
    'Ikechukwu Dike',
    'Josephine Appiah',
    'Nneka Okafor',
  ],
  [table(2)]: [
    'Dapo Olatunji',
    'Efua Asante',
    'Folasade Bello',
    'Gideon Addo',
    'Hadiza Umar',
    'Kojo Frimpong',
    'Lola Shittu',
    'Mercy Shittu',
    'Samuel Boateng',
    held('Samuel Boateng'),
  ],
  [table(3)]: [
    'Abena Owusu',
    'Kwame Mensah',
    'Ngozi Eze',
    'Marta Silva',
    'Sophie Laurent',
    'Marc Laurent',
    'Ifeoma Nwosu',
    'Abiodun Salako',
  ],
  [table(4)]: [
    'Funke Alabi',
    'Gbenga Ojo',
    'Habib Lawal',
    'Ireti Coker',
    'Jelani Okeke',
    'Kemi Adewale',
    'Lekan Popoola',
    'Nkechi Ibe',
    'Olu Martins',
    'Simi Dada',
  ],
  [table(5)]: [
    'Halima Yusuf',
    'Ikenna Umeh',
    'Chioma Umeh',
    'Musa Yusuf',
    'Aisha Yusuf',
    'Segun Adeleke',
    'Bisi Adeleke',
    held('Segun Adeleke', 2),
  ],
  [table(6)]: ['Jumoke Salako', 'Kunle Aina', 'Kelechi Obi', 'Laila Rahman'],
};

const LAST_IN: Sittings = {
  [TOP]: ['Ruth Nwachukwu', 'Daniel Nwachukwu'],
  [table(3)]: ['Amaka Eze', 'Isabel Carvalho'],
  [table(5)]: ['Adebayo Ogunlesi', 'Funmi Ogunlesi'],
  [table(6)]: [
    'Ifeanyi Obi',
    'Imani Njoroge',
    'Inês Duarte',
    'Rui Duarte',
    'André Moreau',
    'Claire Moreau',
  ],
  [table(7)]: [
    'Jide Akintola',
    'Kosi Nnamdi',
    'Nadine Keller',
    'Nkem Okafor',
    'Uju Okafor',
    'Onyeka Eze',
    'Priya Nair',
    'Stella Anya',
    'Alhaji Musa Bello',
    held('Alhaji Musa Bello'),
  ],
  [table(8)]: [
    'Kwabena Osei',
    'Morenike Balogun',
    'Deji Balogun',
    'Olamide Fashola',
    'Patience Quaye',
    'Peter Igwe',
    'Rotimi Sanni',
    'Seyi Akinwale',
    'Temi Ogunleye',
    held('Temi Ogunleye'),
  ],
  [table(9)]: [
    'Adaora Nnamdi',
    'Anjali Mehta',
    'Ayodele Fashola',
    'João Almeida',
    'Uche Mbah',
    'Zainab Bello',
    'Zoë Martin',
    held('Zoë Martin'),
  ],
};

function sitting(...rounds: readonly Sittings[]): SeatingGuest[] {
  const seats = new Map<string, SeatingGuest['seat']>();
  const next = new Map<string, number>();
  for (const [id, people] of rounds.flatMap((round) => Object.entries(round)))
    for (const who of people) {
      const seat = (next.get(id) ?? 0) + 1;
      next.set(id, seat);
      if (who == null) continue;
      const guest = typeof who === 'string' ? guestId(who) : companionId(who.lead, who.nth);
      seats.set(guest, { kind: 'table', id, seat });
    }

  return GUESTS.map((guest) => ({ ...guest, seat: seats.get(guest.id) ?? null }));
}

function furnished(
  one: Pick<SeatingTable, 'id' | 'name' | 'xCm' | 'yCm'> & Partial<SeatingTable>,
): SeatingTable {
  return {
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    sectionId: null,
    endSeats: 0,
    rotation: 0,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
    ...one,
  };
}

const TABLES: readonly SeatingTable[] = [
  furnished({
    id: TOP,
    name: 'Top table',
    shape: 'head',
    seats: 8,
    widthCm: 560,
    lengthCm: 90,
    sectionId: 'top',
    xCm: 1200,
    yCm: 320,
  }),
  ...Array.from({ length: 10 }, (_, index) =>
    furnished({
      id: table(index + 1),
      name: `Table ${index + 1}`,
      sectionId: index < 5 ? 'stage' : 'garden',
      xCm: 320 + (index % 5) * 440,
      yCm: index < 5 ? 730 : 1320,
      unusableSeats: index === 9 ? [10] : [],
    }),
  ),
];

export function landmark(
  id: string,
  kind: RoomFeature['kind'],
  [xCm, yCm, widthCm, lengthCm]: readonly [number, number, number, number],
  name: string | null = null,
): RoomFeature {
  return {
    id,
    kind,
    name,
    shape: 'rectangle',
    widthCm,
    lengthCm,
    rotation: 0,
    xCm,
    yCm,
    version: 1,
    changedBy: null,
  };
}

const LANDMARKS: readonly RoomFeature[] = [
  landmark('stage', 'stage', [1200, 95, 800, 150]),
  landmark('bar', 'bar', [350, 90, 300, 80]),
  landmark('gifts', 'area', [2050, 100, 400, 100], 'Gift table'),
  landmark('exit-left', 'exit', [15, 1025, 30, 160]),
  landmark('exit-right', 'exit', [2385, 1025, 30, 160]),
];

const MAIN_HALL = { roomName: 'Main hall', widthCm: 2400, lengthCm: 1800 } as const;

function wedding(guests: SeatingGuest[]): SeatingPlan {
  const section = (id: string, name: string, colour: 'plum' | 'blue' | 'teal') => ({
    id,
    name,
    colour,
    version: 1,
    tables: 0,
    rows: 0,
    singleSeats: 0,
    seats: 0,
  });

  return settled({
    ...startedPlan('wedding', MAIN_HALL, []),
    guests,
    tables: [...TABLES],
    features: [...LANDMARKS],
    sections: [
      section('top', 'Top table', 'plum'),
      section('stage', 'Near the stage', 'blue'),
      section('garden', 'By the garden', 'teal'),
    ],
  });
}

export const WEDDING: SeatingPlan = wedding(sitting(SITTING));
export const EVERYONE_SEATED: SeatingPlan = wedding(sitting(SITTING, LAST_IN));

export const LUCIA = 'Lucía Ortega';
/** Seven on the day: one who had not made up their mind, one who had said no, a walk-in and two parties. */
export const ON_THE_DAY: SeatingPlan = [
  arrives(guestId(LUCIA), '17:52'),
  arrives(guestId('Adebayo Ogunlesi'), '17:58'),
  arrives(companionId('Adebayo Ogunlesi'), '17:58'),
  arrives(NOT_COMING, '18:01'),
  arrives(WALK_IN, '18:03'),
  arrives(guestId('Zoë Martin'), '18:06'),
  arrives(companionId('Zoë Martin'), '18:06'),
].reduce((plan, arrival) => arrival(plan), WEDDING);

export const ROW = 'row-a';
export const SINGLE = 'seat-a';
const IN_THE_ROW = ['Adaora Nnamdi', 'Jide Akintola', 'Priya Nair'];

/** A plan made on an iPad can have both, and a phone shows them. */
export const WITH_ROW_AND_SEAT: SeatingPlan = settled({
  ...WEDDING,
  rows: [
    {
      id: ROW,
      label: 'A',
      sectionId: 'garden',
      seats: 8,
      spacingCm: 60,
      rotation: 0,
      xCm: 760,
      yCm: 1620,
      unusableSeats: [],
      version: 1,
      changedBy: null,
      seated: [],
    },
  ],
  singleSeats: [
    {
      id: SINGLE,
      name: 'Seat A',
      sectionId: 'garden',
      xCm: 1640,
      yCm: 1620,
      unusable: false,
      version: 1,
      changedBy: null,
      seated: [],
    },
  ],
  guests: WEDDING.guests.map((guest): SeatingGuest => {
    const inRow = IN_THE_ROW.indexOf(guest.fullName ?? '');
    if (inRow >= 0) return { ...guest, seat: { kind: 'row', id: ROW, seat: inRow + 1 } };

    return guest.fullName === 'Kosi Nnamdi'
      ? { ...guest, seat: { kind: 'seat', id: SINGLE, seat: 1 } }
      : guest;
  }),
});

export const PHONE_ROOM = { roomName: 'Main hall', widthCm: 1000, lengthCm: 1500 };
export const PRIVATE_ROOM = { roomName: 'Private dining room', widthCm: 600, lengthCm: 800 };
export const SMALL_ROOM = { roomName: 'Snug', widthCm: 300, lengthCm: 400 };
export const COLLEAGUES_ROOM = { roomName: 'Garden room', widthCm: 2000, lengthCm: 800 };

/** English only: a screen passes its own words, so the table is named in the reader's language. */
export function onPhone(id: string): Adding {
  return { id, named: (n) => `Table ${n}`, mustFit: true, on: 'phone' };
}

export function onIPad(id: string): Adding {
  return { ...onPhone(id), mustFit: false, on: 'tablet' };
}

export function phonePlan(
  tables: number,
  room: Pick<SeatingPlan, 'roomName' | 'widthCm' | 'lengthCm'> = PHONE_ROOM,
): SeatingPlan {
  return Array.from({ length: tables }).reduce<SeatingPlan>(
    (plan, _, index) => {
      const added = addTable(plan, 'round', onPhone(table(index + 1)));
      if (added.kind !== 'done') throw new Error(`Table ${index + 1} does not fit`);

      return added.plan;
    },
    startedPlan('phone', room, GUESTS),
  );
}

export const FULL_ROOM = phonePlan(4, PRIVATE_ROOM);

const ACROSS = 10;
const MOST_PARTIES = 800;
const [PITCH_X, PITCH_Y] = [440, 590];

export function crowd(people: number): SeatingPlan {
  const parties: Asked[] = [];
  for (let count = 0, at = 0; count < people; at += 1) {
    const lead = crowdName(at);
    const plus = at % 4 === 1 && count + 2 <= people;
    parties.push({
      lead,
      reply: 'coming',
      ...(at % 5 === 0 ? {} : { group: GROUP_ORDER[at % GROUP_ORDER.length]! }),
      ...(plus ? { with: [at % 8 === 1 ? null : crowdName(MOST_PARTIES + at)] } : {}),
    });
    count += plus ? 2 : 1;
  }
  const tables = Math.ceil(people / 10) + 1;
  const seats = Math.floor((people * 3) / 5);

  return settled({
    ...startedPlan('crowd', { ...MAIN_HALL, ...crowdRoom(tables) }, []),
    guests: guestsOf(parties).map((guest, index) => ({
      ...guest,
      seat:
        index < seats
          ? { kind: 'table', id: table(Math.floor(index / 10) + 1), seat: (index % 10) + 1 }
          : null,
    })),
    tables: Array.from({ length: tables }, (_, index) =>
      furnished({
        id: table(index + 1),
        name: `Table ${index + 1}`,
        xCm: 320 + (index % ACROSS) * PITCH_X,
        yCm: 320 + Math.floor(index / ACROSS) * PITCH_Y,
      }),
    ),
  });
}

function crowdRoom(tables: number) {
  return {
    widthCm: 640 + (ACROSS - 1) * PITCH_X,
    lengthCm: 640 + (Math.ceil(tables / ACROSS) - 1) * PITCH_Y,
  };
}
