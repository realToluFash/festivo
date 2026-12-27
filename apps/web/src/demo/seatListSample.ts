import { EARLIER_AT, tidied } from './autoSeat.ts';
import { featured } from './roomFeatures.ts';
import { type Chair, type Item, type Party, type Plan, PRIYA, SEATING_AT, YOU } from './seating.ts';
import {
  type BoxWrong,
  type Check,
  type Choices,
  type ListRead,
  type NameLine,
  NO_CHOICES,
  OUT,
  boxWrong,
  checkList,
  readList,
} from './seatList.ts';
import {
  type PlanChange,
  type SeatMove,
  type Stay,
  WEDDING_BEYOND,
  choicesKept,
  listUndone,
  planChanges,
  seatedFromList,
  worldOf,
} from './seatListPlan.ts';
import {
  LIST_STATE_NAMES,
  type ListSeatingState,
  type ListState,
  isListState,
} from './seatListStates.ts';
import { type ListLang, listWords } from './seatListWords.ts';
import { sampleNotes } from './seatingNotes.ts';
import { type Ui, freshUi, proposedUi } from './seatingSeed.ts';
import type { DemoLink } from './settings.ts';
import { SHARE_BY, shareOf } from './shareTables.ts';

const FIRST = 'Ada Bola Chidi Dami Efe Femi Gozie Halima Ike Jide Kemi Lara Musa Nneka Ola Peju';
const LAST =
  'Adeleke Balogun Chukwu Danladi Ekwueme Fashola Garba Ibekwe Johnson Lawal Mohammed Nwachukwu';
const NAMES = LAST.split(' ').flatMap((last) =>
  FIRST.split(' ').map((first) => `${first} ${last}`),
);
const BIG_NAMES = NAMES.slice(0, 159);

const inEights = [...BIG_NAMES, 'Uncle Segun'].flatMap((name, at) =>
  at % 8 === 0 ? [`${at === 0 ? '' : '\n'}Table ${at / 8 + 1}`, name] : [name],
);
const overLong = Array.from({ length: 1204 }, (_, at) => NAMES[at % NAMES.length] ?? '').flatMap(
  (name, at) => (at % 10 === 0 ? [`${at === 0 ? '' : '\n'}Table ${at / 10 + 1}`, name] : [name]),
);

export const LISTS = {
  main: 'Table 10\nKwame Mensah\nAmaka Eze\nZoe Martin\n\nTable 8\n1. Inês Duarte\n2. rui duarte\n3. Lucia Ortega\n4. Tomás Ferreira\n5. Omar Haddad\n\nTable 4: Sophie Laurent, Marc Laurent\nTable 9: Marta Silva, Yusuf Danjuma, Uncle Segun',
  all: 'Hugo Lambert\nNadia Rahman\n\nTable 8\nInês Duarte\nRui Duarte\nAuntie Bisi\nFatima Bello\n\nMesa 4\nSophie Laurent\nMarc Laurent\n\nRose\nKwame Mensah\n\nTable 9\nMarta Silva\nLucía Ortega\nTomás Ferreira\nAmaka Eze\n\nTable 10\nLucía Ortega',
  nobody: 'Table 8\nTomás Ferreira\nInes D\nLucía Ortega',
  shared: 'Table 10\nFatima Bello\nKwame Mensah',
  twice: 'Table 8\nTomás Ferreira\nLucía Ortega\n\nTable 10\nKwame Mensah\nLucia Ortega',
  heading:
    'Table 8\nTomás Ferreira\n\nMesa 10\nKwame Mensah\nInês Duarte\nRui Duarte\nYusuf Danjuma',
  same: 'Table 8\nTomás Ferreira\n\nRose\nInês Duarte\nRui Duarte\nLucía Ortega',
  before: 'Inês Duarte\nRui Duarte\nLucía Ortega\n\nTable 10\nKwame Mensah',
  over: 'Table 9\nInês Duarte\nRui Duarte\nLucía Ortega\nTomás Ferreira',
  header:
    'Name\tTable\nInês Duarte\tTable 8\nRui Duarte\tTable 8\nKwame Mensah\tTable 10\nMarta Silva\tTable 9',
  columns:
    'Name\tTable\tMenu\tNotes\nInês Duarte\tTable 8\tFish\tSits with Rui\nRui Duarte\tTable 8\tBeef\t\nKwame Mensah\tTable 10\tFish\t',
  moves:
    'Table 10\nZoe Martin\nLeila Haddad\nOmar Haddad\nKwame Mensah\n\nTable 8\nAmara Diallo\nMoussa Diallo\nTomás Ferreira\n\nTable 9: Yusuf Danjuma',
  broken:
    'Table 8\nInês Duarte\nTomás Ferreira\n\nTable 10\nRui Duarte\nLucía Ortega\n\nTable 7\nAmara Diallo\nMoussa Diallo\n\nTable 9: Marta Silva\nTable 4: Sophie Laurent, Marc Laurent',
  nobodyToSeat:
    'Table 8\nAmara Diallo\nMoussa Diallo\nZoe Martin\n\nTable 9\nNia Okafor\nObi Okafor\nYusuf Danjuma',
  example: 'Table 4\n1. ada obi\nTunde Bello\n\nMesa 5\nNgozi Eze\nKemi Ade\nUncle Segun',
  big: inEights.join('\n'),
  tooMany: overLong.join('\n'),
} as const;

export type ListName = keyof typeof LISTS;

const EMPTY: Chair = { state: 'empty' };

function round(id: string, name: string, seats: number, x: number, y: number): Item {
  return {
    id,
    kind: 'round',
    name,
    x,
    y,
    d: seats > 8 ? 180 : 140,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: seats }, () => EMPTY),
  };
}

function guest(id: string, name: string, companions: readonly string[] = [], unnamed = 0): Party {
  return {
    id,
    name,
    companions: [...companions],
    group: null,
    reply: 'coming',
    ...(unnamed > 0 && { unnamed }),
  };
}

function wedding(): Ui {
  return { ...freshUi(), tab: 'seat', beyond: WEDDING_BEYOND };
}

function withRose(): Ui {
  const ui = wedding();
  const added = [round('rose1', 'Rosé', 8, 1200, 1420), round('rose2', 'Rose', 10, 1480, 1420)];

  return { ...ui, plan: { ...ui.plan, items: [...ui.plan.items, ...added] } };
}

/** The AC's worked example: two empty tables of 8, Ada with a Held companion, two people called Tunde Bello. */
export function exampleUi(): Ui {
  const plan: Plan = {
    room: { name: 'Main hall', w: 1200, l: 800 },
    items: [round('t4', 'Table 4', 8, 400, 400), round('t5', 'Table 5', 8, 800, 400)],
    sections: [],
  };

  return {
    ...freshUi(),
    tab: 'seat',
    plan,
    tray: [
      guest('ada', 'Ada Obi', ['Guest of Ada Obi'], 1),
      guest('tunde1', 'Tunde Bello'),
      guest('aisha', 'Aisha Bello', ['Tunde Bello']),
      guest('kemi', 'Kemi Ade'),
    ],
    beyond: {
      others: [{ id: 'ngozi', name: 'Ngozi Eze', host: null, reply: 'notComing' }],
      held: ['Guest of Ada Obi'],
    },
  };
}

const BIG_NOT_COMING = [40, 77, 118];

/** 160 lines at 20 tables of 8: 8 already there, 3 not coming, 1 nobody has, 148 to seat. */
function bigUi(): Ui {
  const seated = BIG_NAMES.slice(0, 8);
  const items = Array.from({ length: 20 }, (_, at) => {
    const item = round(
      `b${at + 1}`,
      `Table ${at + 1}`,
      8,
      280 + (at % 5) * 460,
      240 + Math.floor(at / 5) * 440,
    );

    return at > 0
      ? item
      : {
          ...item,
          chairs: seated.map((who, index): Chair => {
            const host = index % 2 === 1 ? seated[index - 1] : undefined;
            return { state: 'taken', who, party: `g${index}`, ...(host != null && { host }) };
          }),
        };
  });
  const others = BIG_NAMES.map((name, at) => ({ name, at })).slice(8);

  return {
    ...freshUi(),
    tab: 'seat',
    plan: { room: { name: 'Main hall', w: 2400, l: 1800 }, items, sections: [] },
    tray: others
      .filter((one) => !BIG_NOT_COMING.includes(one.at))
      .map((one) => guest(`g${one.at}`, one.name)),
    beyond: {
      others: others
        .filter((one) => BIG_NOT_COMING.includes(one.at))
        .map((one) => ({ id: `g${one.at}`, name: one.name, host: null, reply: 'notComing' })),
      held: [],
    },
  };
}

/** What a colleague did while the list was checked: a table renamed, one filled, Lucía Not coming, Tomás removed, Zoe moved. */
export function changedPlan(ui: Ui): Ui {
  const beyond = ui.beyond ?? WEDDING_BEYOND;
  const newcomers = ['Dapo Cole', 'Kemi Cole'];
  const lucia = ui.tray.find((party) => party.id === 'lucia');
  const zoe = ui.plan.items.flatMap((item) => item.chairs).find((one) => one.who === 'Zoe Martin');
  const free =
    ui.plan.items
      .find((item) => item.id === 't3')
      ?.chairs.findIndex((chair) => chair.state === 'empty') ?? -1;
  const moved =
    zoe == null || free < 0
      ? ui.plan.items
      : ui.plan.items.map((item) => ({
          ...item,
          chairs: item.chairs.map((chair, index) =>
            chair === zoe ? EMPTY : item.id === 't3' && index === free ? zoe : chair,
          ),
        }));
  const items = moved.map((item) => {
    if (item.id === 't10') return { ...item, name: 'Garden table' };
    if (item.id !== 't4') return item;
    const names = [...newcomers];

    return {
      ...item,
      chairs: item.chairs.map((chair): Chair => {
        const who = chair.state === 'empty' ? names.shift() : undefined;
        return who == null
          ? chair
          : {
              state: 'taken',
              who,
              party: 'cole',
              ...(who !== newcomers[0] && { host: 'Dapo Cole' }),
            };
      }),
    };
  });

  return {
    ...ui,
    plan: { ...ui.plan, items },
    tray: ui.tray.filter((party) => party !== lucia && party.id !== 'tomas'),
    beyond:
      lucia == null
        ? beyond
        : {
            ...beyond,
            others: [
              ...beyond.others,
              { id: lucia.id, name: lucia.name, host: null, reply: 'notComing' },
            ],
          },
  };
}

export function worldIn(ui: Ui) {
  return worldOf(ui.plan, ui.tray, ui.beyond ?? WEDDING_BEYOND);
}

export function doneWords(check: Check): string {
  const { many } = listWords('en');

  return [
    many('done', check.changed.length),
    many('doneAt', check.usedTables.length),
    ...(check.left.length === 0 ? [] : [many('doneLeft', check.left.length)]),
  ].join(' ');
}

export function undoneWords(back: number, stays: readonly Stay[]): string {
  const { many, listed } = listWords('en');
  const groups = new Map<string, Stay[]>();

  for (const stay of stays) {
    const key = `${stay.at}|${stay.taken ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), stay]);
  }

  return [
    many('undone', back),
    ...[...groups.values()].flatMap((group) => {
      const [first] = group;
      if (first == null) return [];
      const stay = many('stays', group.length, {
        names: listed(group.map((one) => one.who)),
        table: first.at,
      });
      const why =
        first.taken == null
          ? many('changedSeat', group.length)
          : many('taken', group.length, { table: first.taken });

      return [stay, why];
    }),
  ].join(' ');
}

export function changeWords(change: PlanChange): string {
  const { words, say, many } = listWords('en');

  switch (change.kind) {
    case 'gone':
      return say(words.changeGone, { table: change.table });
    case 'renamed':
      return say(words.changeRenamed, { table: change.table, to: change.to });
    case 'filled':
      return many('changeFilled', change.more, { table: change.table });
    case 'notComing':
      return say(words.changeNotComing, { name: change.who });
    case 'removed':
      return say(words.changeRemoved, { name: change.who });
    case 'moved':
      return say(words.changeMoved, { name: change.who, table: change.table });
    case 'unseated':
      return say(words.changeUnseated, { name: change.who });
  }
}

/** Seating after Seat: the plan with everyone in place, and one Undo for the whole list. */
export function savedUi(ui: Ui, check: Check): Ui {
  const { plan, tray, moves } = seatedFromList(ui.plan, ui.tray, check);

  return {
    ...ui,
    ...tidied(plan, tray, ui.auto),
    tray,
    tab: 'seat',
    chosen: [],
    chair: null,
    panel: null,
    picked: null,
    moving: null,
    pop: null,
    bar: { kind: 'undo', words: doneWords(check), does: 'undo', list: true },
    undo: { plan: ui.plan, tray: ui.tray, auto: ui.auto, list: moves },
    focus: 'bar',
    save: 'saved',
    spoken: '',
  };
}

export function undoneUi(now: Ui, undo: NonNullable<Ui['undo']>, moves: readonly SeatMove[]): Ui {
  const { plan, tray, back, stays } = listUndone(now.plan, {
    plan: undo.plan,
    tray: undo.tray,
    moves,
  });

  return {
    ...now,
    ...tidied(plan, tray, undo.auto ?? now.auto),
    tray,
    undo: null,
    bar: { kind: 'undo', words: undoneWords(back, stays), list: true },
    hover: null,
    save: 'saving',
    spoken: '',
  };
}

export type Outcome = 'ok' | 'changed' | 'fails';

export interface ListStart {
  ui: Ui;
  screen: 'box' | 'check';
  text: string;
  read: ListRead | null;
  choices: Choices;
  wrong: BoxWrong | null;
  lang: ListLang;
  typed: { line: string; words: string } | null;
  changes: readonly PlanChange[];
  failed: boolean;
  busy: boolean;
  asking: boolean;
  outcome: Outcome;
}

type Pick = (read: ListRead) => Partial<Choices>;

const none: Pick = () => ({});
const lineOf = (read: ListRead, written: string): string =>
  read.lines.find((line): line is NameLine => line.kind === 'name' && line.written === written)
    ?.id ?? '';
const segunOut: Pick = (read) => ({ person: { [lineOf(read, 'Uncle Segun')]: OUT } });
const settledExample: Pick = (read) => ({
  person: { [lineOf(read, 'Tunde Bello')]: 'tunde1', [lineOf(read, 'Uncle Segun')]: OUT },
  head: { 'c:mesa 5': 't5' },
});
const mesaOut: Pick = (read) => ({
  person: { [lineOf(read, 'Tunde Bello')]: 'tunde1' },
  head: { 'c:mesa 5': OUT },
});

function box(text = '', more: Partial<ListStart> = {}): ListStart {
  const ui = more.ui ?? wedding();

  return {
    ui,
    screen: 'box',
    text,
    read: null,
    choices: NO_CHOICES,
    wrong: null,
    lang: 'en',
    typed: null,
    changes: [],
    failed: false,
    busy: false,
    asking: false,
    outcome: 'ok',
    ...more,
  };
}

const refusedBox = (text: string): ListStart =>
  box(text, { wrong: boxWrong(readList(text, worldIn(wedding()))) });

function checking(list: ListName, pick: Pick = none, more: Partial<ListStart> = {}): ListStart {
  const start = box(LISTS[list], more);
  const read = readList(start.text, worldIn(start.ui));

  return {
    ...start,
    screen: 'check',
    read,
    choices: { ...NO_CHOICES, ...pick(read) },
    ...more,
  };
}

function saved(ui: Ui, list: ListName, pick: Pick): Ui {
  const world = worldIn(ui);
  const read = readList(LISTS[list], world);

  return savedUi(ui, checkList(read, { ...NO_CHOICES, ...pick(read) }, world));
}

/** The save against a plan a colleague changed; null when nothing this list touches changed, so it still fits. */
export function refusedBy(ui: Ui, text: string, read: ListRead, choices: Choices) {
  const next = changedPlan(ui);
  const was = worldIn(ui);
  const world = worldIn(next);
  const again = readList(text, world);
  const kept = choicesKept(choices, was, world);
  const check = checkList(again, kept, world);
  const changes = planChanges(read, checkList(read, choices, was), check, world.places);

  return changes.length === 0 ? null : { ui: next, read: again, choices: kept, check, changes };
}

function refusedStart(): ListStart {
  const start = checking('main', segunOut);
  const after = start.read && refusedBy(start.ui, start.text, start.read, start.choices);

  if (after == null) return start;
  const { ui, read, choices, changes } = after;

  return { ...start, ui, read, choices, changes };
}

const BROKEN_NEEDS: Ui['needs'] = {
  'Marta Silva': { access: ['near_exit'] },
  'Sophie Laurent': { access: ['wheelchair_space'] },
};

function brokenUi(needs: Ui['needs']): Ui {
  const ui = wedding();

  return {
    ...ui,
    plan: featured(ui.plan),
    needs,
    notes: { ...ui.notes, list: sampleNotes() },
  };
}

function sharedUi(): Ui {
  const shared = shareOf('shareShared');

  return {
    ...proposedUi(wedding(), PRIYA, EARLIER_AT),
    spoken: '',
    share: { ...shared, by: shared.by ?? SHARE_BY },
  };
}

const STATES = {
  box: () => box(),
  filled: () => box(LISTS.main),
  nothing: () => refusedBox(''),
  tooMany: () => refusedBox(LISTS.tooMany),
  columns: () => refusedBox(LISTS.columns),
  back: () => ({ ...checking('main', segunOut), screen: 'box' as const }),
  all: () => checking('all', none, { ui: withRose() }),
  nobody: () => {
    const start = checking('nobody');
    return {
      ...start,
      typed: start.read && { line: lineOf(start.read, 'Ines D'), words: 'ines' },
    };
  },
  shared: () => checking('shared'),
  twice: () => checking('twice'),
  heading: () => checking('heading'),
  same: () => checking('same', none, { ui: withRose() }),
  before: () => checking('before'),
  over: () => checking('over'),
  header: () => checking('header'),
  settled: () =>
    checking('heading', () => ({
      head: { 'c:mesa 10': OUT },
    })),
  moves: () => checking('moves'),
  broken: () =>
    checking('broken', none, {
      ui: brokenUi(BROKEN_NEEDS),
    }),
  brokenNoNeeds: () =>
    checking('broken', none, {
      ui: brokenUi({}),
    }),
  sharedTables: () =>
    checking('main', segunOut, {
      ui: sharedUi(),
    }),
  blocked: () => checking('all', none, { ui: withRose() }),
  ready: () => checking('big', segunOut, { ui: bigUi() }),
  nobodyToSeat: () => checking('nobodyToSeat'),
  saving: () => checking('main', segunOut, { busy: true }),
  changed: () => refusedStart(),
  failed: () => checking('main', segunOut, { failed: true }),
  closing: () => checking('main', segunOut, { asking: true }),
  example: () => box(LISTS.example, { ui: exampleUi() }),
  exampleCheck: () => checking('example', none, { ui: exampleUi() }),
  exampleSettled: () =>
    checking('example', settledExample, {
      ui: exampleUi(),
    }),
  headingOut: () => checking('example', mesaOut, { ui: exampleUi() }),
  frBox: () => box(LISTS.example, { ui: exampleUi(), lang: 'fr' }),
  frCheck: () => checking('example', none, { ui: exampleUi(), lang: 'fr' }),
} satisfies Record<ListState, () => ListStart>;

export function listStart(raw: string | null, from: Ui | null): ListStart {
  if (isListState(raw)) return STATES[raw]();
  return from == null ? STATES.box() : box('', { ui: from });
}

export function listSeedOf(state: ListSeatingState): Ui {
  switch (state) {
    case 'fromListEntry':
      return { ...wedding(), focus: 'list-entry' };
    case 'fromListAllSeated':
      return {
        ...wedding(),
        tray: wedding().tray.filter((party) => party.reply !== 'coming'),
      };
    case 'fromListNoTables': {
      const ui = wedding();
      return { ...ui, plan: { ...ui.plan, items: [] } };
    }
    case 'fromListReadOnly':
      return { ...wedding(), readOnly: true, people: [YOU] };
    case 'fromListSeated':
      return saved(wedding(), 'main', segunOut);
    case 'fromListUndone': {
      const ui = saved(wedding(), 'main', segunOut);
      return ui.undo == null ? ui : undoneUi(ui, ui.undo, ui.undo.list ?? []);
    }
    case 'fromListUndoneSome':
      return undoneSome();
    case 'fromListExampleSeated':
      return saved(exampleUi(), 'example', settledExample);
    case 'fromListHeadingOutSeated':
      return saved(exampleUi(), 'example', mesaOut);
  }
}

/** Before Undo, a colleague gave Hugo Lambert the chair Zoe Martin left at Table 8, and moved Marta Silva to Table 3. */
function undoneSome(): Ui {
  const ui = saved(wedding(), 'main', segunOut);
  const zoe = ui.undo?.list?.find((move) => move.who === 'Zoe Martin')?.was;
  const marta = ui.plan.items
    .flatMap((item) => item.chairs)
    .find((chair) => chair.who === 'Marta Silva');
  let moved = false;
  const items = ui.plan.items.map((item) => ({
    ...item,
    chairs: item.chairs.map((chair, index): Chair => {
      if (item.id === zoe?.table && index === zoe.chair)
        return { state: 'taken', who: 'Hugo Lambert', party: 'hugo', reply: 'notSure' };
      if (chair === marta) return EMPTY;
      if (item.id !== 't3' || moved || marta == null || chair.state !== 'empty') return chair;
      moved = true;
      return marta;
    }),
  }));
  const now = {
    ...ui,
    plan: { ...ui.plan, items },
    tray: ui.tray.filter((party) => party.id !== 'hugo'),
  };

  return ui.undo == null ? now : undoneUi(now, ui.undo, ui.undo.list ?? []);
}

export const LIST_AT = `${SEATING_AT}/list`;

const linksTo = (states: readonly ListState[]): DemoLink[] =>
  states.map((state) => ({
    to: state === 'box' ? LIST_AT : `${LIST_AT}?state=${state}`,
    name: LIST_STATE_NAMES[state],
  }));

export const LIST_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Step one: the box',
    states: linksTo(['box', 'filled', 'nothing', 'tooMany', 'columns', 'back']),
  },
  {
    name: 'Step two: what needs a look',
    states: linksTo([
      'all',
      'nobody',
      'shared',
      'twice',
      'heading',
      'same',
      'before',
      'over',
      'header',
      'settled',
      'headingOut',
    ]),
  },
  {
    name: 'Nothing to fix, said',
    states: linksTo(['moves', 'broken', 'brokenNoNeeds', 'sharedTables']),
  },
  {
    name: 'The button and the save',
    states: linksTo(['blocked', 'ready', 'nobodyToSeat', 'saving', 'changed', 'failed', 'closing']),
  },
  {
    name: 'The worked example, and longer words',
    states: linksTo(['example', 'exampleCheck', 'exampleSettled', 'frBox', 'frCheck']),
  },
];
