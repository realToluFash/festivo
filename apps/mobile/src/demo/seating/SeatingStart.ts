import { startOf as assistantStartOf } from '../assistant/assistantModel.ts';
import { membersOf } from '../assistant/seatProposal.ts';
import { type Action, reduce } from './SeatingActs.ts';
import { free } from './SeatingGeometry.ts';
import {
  type Layout,
  NO_FIELDS,
  type Seating,
  type SeatingState,
  type ViewName,
  type Zoom,
  itemOf,
  partyOf,
  partySize,
  seatOf,
  seatedId,
  sheetPaper,
} from './SeatingModel.ts';
import {
  ABOVE_FOUR,
  ANA,
  CHIEF_HOUSEHOLD,
  CHIEF_NAMED,
  CHIEF_PLACE_LEFT,
  COLOURS,
  FOLAKE,
  type Item,
  JULIEN,
  KWAME,
  NEXT_FOUR,
  NGOZI,
  NOT_YET,
  ORG_COUNTRY,
  PRIYA,
  ROOM,
  SADE,
  SECTIONS,
  SIX,
  TOM,
  longNameItems,
  sampleItems,
  sampleTray,
} from './SeatingSample.ts';
import { type Meanwhile, layoutPick, withLongName } from './SeatingLayouts.ts';
import { W, say } from './SeatingWords.ts';

const BOTH = [PRIYA, SADE];
/** Julien Moreau chose seat 2 of Table 9 (sc-60717). */
const ON_SEAT = { t9: [{ who: JULIEN, seat: 1 }] };
/** Priya Shah then Ana Souza chose Table 7; Julien Moreau, Tom Baker and Ngozi Eze, in that order, Table 9 (sc-60717). */
const TWO = {
  t7: [{ who: PRIYA }, { who: ANA }],
  t9: [{ who: JULIEN }, { who: TOM }, { who: NGOZI }],
};
const FIVE = [PRIYA, ANA, JULIEN, TOM, NGOZI];
/** The Floor plan's stacks (sc-140932): Priya Shah then Ana Souza on Table 7; five on Table 10; on Table 4, Lena Fischer the table, then Sofia Rossi and Yuki Tanaka its seat 2. */
const STACKED = {
  t7: [{ who: PRIYA }, { who: ANA }],
  t10: [JULIEN, TOM, NGOZI, ...NEXT_FOUR.slice(0, 2)].map((who) => ({ who })),
  t4: [
    { who: ABOVE_FOUR[0] ?? PRIYA },
    { who: ABOVE_FOUR[1] ?? PRIYA, seat: 1 },
    { who: ABOVE_FOUR[2] ?? PRIYA, seat: 1 },
  ],
};
/** Five on Table 2, moved up by the room's top wall, where a stack climbing from the ring's top would leave the canvas (#144101). */
const BY_THE_WALL = { t2: STACKED.t10 };
const STACKED_PEOPLE = [...FIVE, ...NEXT_FOUR.slice(0, 2), ...ABOVE_FOUR.slice(0, 3)];

export function blank(layout: Layout): Seating {
  const day = layout === 'phone';
  return {
    layout,
    load: 'ready',
    day,
    readOnly: false,
    offline: false,
    comingBack: false,
    goingOff: false,
    incoming: null,
    country: ORG_COUNTRY,
    units: 'metric',
    room: ROOM,
    items: sampleItems(day),
    sections: [...SECTIONS],
    tray: sampleTray(day),
    requests: {},
    notYet: [...NOT_YET],
    view: 'Floor plan',
    tab: 'Arrange',
    arrange: 'room',
    sectionKey: null,
    backToSection: null,
    chosen: null,
    chair: null,
    picked: null,
    lit: [],
    bar: null,
    undo: null,
    undoRefuses: false,
    save: 'saved',
    people: [PRIYA],
    presence: 'chips',
    rings: {},
    ask: null,
    pop: null,
    sheet: null,
    fields: NO_FIELDS,
    start: { name: '', width: '', length: '', errors: {} },
    layouts: layoutPick(),
    roomDraft: { name: ROOM.name, width: '24', length: '18', error: null },
    outside: [],
    wallAt: null,
    sectionForm: { name: '', colour: 'Blue', error: null },
    zoom: null,
    shown: null,
    size: null,
    ghost: null,
    tip: null,
    placing: null,
    placeAnother: true,
    snap: true,
    listTab: 'With space',
    listOpen: null,
    listFocus: null,
    tableFilter: null,
    trayOpen: false,
    search: '',
    group: null,
    showNotYet: false,
    paper: sheetPaper(ORG_COUNTRY),
    preparing: null,
    printAs: 'pdf',
    printFailed: null,
    refreshing: false,
    spoken: null,
    guest: null,
    held: true,
    serial: 1,
  };
}

const run = (m: Seating, ...actions: Action[]): Seating => ({
  ...actions.reduce(reduce, m),
  held: true,
});

function moved(m: Seating, id: string, change: Partial<Item>): Seating {
  return { ...m, items: m.items.map((it) => (it.id === id ? { ...it, ...change } : it)) };
}

function added(
  m: Seating,
  it: Partial<Item> & Pick<Item, 'id' | 'kind' | 'name'>,
  seats: number,
): Seating {
  const base = itemOf(m, 't10') as Item;
  const one: Item = {
    ...base,
    d: 0,
    w: 0,
    l: 0,
    ends: 0,
    spacing: 0,
    rot: 0,
    label: '',
    sec: null,
    x: 1200,
    y: 1440,
    chairs: Array.from({ length: seats }, () => ({ state: 'empty', who: null })),
    ...it,
  };
  return { ...m, items: [...m.items, one] };
}

const at = (s: number, x: number, y: number): Zoom => ({
  s,
  centre: { x, y },
});

const BY_WALL = 44;

const byWall = (s: number, x: number, y: number, from: NonNullable<Zoom['from']>): Zoom => ({
  ...at(s, x, y),
  from,
});

function chosen(m: Seating, id: string, extra: Partial<Seating> = {}): Seating {
  return { ...m, chosen: id, tab: 'Arrange', ...extra };
}

function field(m: Seating, key: string, draft: string, error: string | null): Seating {
  return {
    ...m,
    fields: {
      ...m.fields,
      drafts: { [key]: draft },
      errors: error == null ? {} : { [key]: error },
      focus: key,
    },
  };
}

/** Everyone coming seated: each party at the first table with room for all of it. */
function seatEveryone(m: Seating): Seating {
  return m.tray.reduce((now, party) => {
    const table = now.items.find(
      (it) => it.kind !== 'row' && it.kind !== 'single' && free(it) >= partySize(party),
    );
    return table == null
      ? now
      : run(now, { type: 'pick', id: party.id }, { type: 'seatAt', id: table.id });
  }, m);
}

/** sc-209020: everyone seated but one guest coming alone. */
export function oneUnseated(m: Seating): Seating {
  const last = m.tray.find((party) => partySize(party) === 1);
  if (last == null) return m;
  const others = seatEveryone({ ...m, tray: m.tray.filter((party) => party !== last) });

  return settled({ ...others, tray: [last] });
}

/** sc-5223: the household coming without its named guest, first in Without a seat; or, with its named companions seated, only its unnamed place. */
function household(m: Seating, placeLeft: boolean): Seating {
  if (!placeLeft) return { ...m, tray: [CHIEF_HOUSEHOLD, ...m.tray] };
  const withNamed = { ...m, tray: [CHIEF_NAMED, ...m.tray] };
  const table = withNamed.items.find(
    (it) => it.kind !== 'row' && it.kind !== 'single' && free(it) >= partySize(CHIEF_NAMED),
  );
  const seated =
    table == null
      ? withNamed
      : settled(
          run(withNamed, { type: 'pick', id: CHIEF_NAMED.id }, { type: 'seatAt', id: table.id }),
        );

  return { ...seated, trayOpen: m.trayOpen, tray: [CHIEF_PLACE_LEFT, ...seated.tray] };
}

/** sc-177723: Amaka Eze (added to the day's tray on the phone) seated with Seat just, her two unnamed companions waiting first in Without a seat as one party. At Table 4 when it has room, so the iPad keeps tables with exactly 1 free seat for the pair's Seat just (#185312). */
function companionsLeft(m: Seating): Seating {
  const room = (it: Item) => it.kind !== 'row' && it.kind !== 'single' && free(it) >= 1;
  const table = m.items.find((it) => it.id === 't4' && room(it)) ?? m.items.find(room);
  if (table == null) return m;
  const amaka = sampleTray(false).find((p) => p.id === 'amaka');
  const tray = m.tray.some((p) => p.id === 'amaka') || amaka == null ? m.tray : [amaka, ...m.tray];
  const picked = run({ ...m, tray, picked: null }, { type: 'pick', id: 'amaka' });
  const just = settled(
    run({ ...picked, pop: { kind: 'short', id: table.id } }, { type: 'seatJust' }),
  );
  const left = just.tray.filter((p) => p.lead === 'Guest of Amaka Eze');

  return {
    ...just,
    trayOpen: m.trayOpen,
    tray: [...left, ...just.tray.filter((p) => !left.includes(p))],
  };
}

const LONG_REQUEST =
  'Walks with a frame: a clear path from the door and a firm chair with arms that does not fold, please';

/** sc-202198: a lead and their unnamed companion, or the `companion` named, each with their own Access, Other; `long` is 100 characters, the most it takes. */
function asked(lead: string, long = false, companion = `Guest of ${lead}`): Seating['requests'] {
  return {
    [lead]: long ? LONG_REQUEST : 'A chair with arms, and room beside it for crutches',
    [companion]: 'Lip-reads, so a seat facing the speeches',
  };
}

type AccessState = Extract<SeatingState, `access${string}`>;

/** sc-202198's states: the party picked at `table`'s side, its companion picked once the lead sits there, or both there with that table open. */
function accessStates(
  state: AccessState,
  m: Seating,
  party: string,
  alone: string,
  table: string,
  open: (m: Seating) => Seating,
): Seating {
  const lead = m.tray.find((p) => p.id === party)?.lead ?? '';
  const picked = run(m, { type: 'pick', id: party });
  const both = open(settled(run(picked, { type: 'seatAt', id: table })));
  switch (state) {
    case 'accessPicked':
      return { ...picked, requests: asked(lead) };
    case 'accessPickedLow': {
      const low = m.tray.findLast((p) => membersOf(p).length === 2);
      if (low == null) return picked;
      const [first = '', second] = membersOf(low);
      return {
        ...run(m, { type: 'pick', id: low.id }),
        requests: { ...asked(lead), ...asked(first, false, second) },
      };
    }
    case 'accessLong':
      return { ...picked, requests: asked(lead, true) };
    case 'accessPickedOne': {
      const companion = `Guest of ${lead}`;
      return { ...picked, requests: { [companion]: asked(lead)[companion] ?? '' } };
    }
    case 'accessPickedNone':
    case 'accessNoGuests':
      return picked;
    case 'accessNone':
      return { ...run(m, { type: 'pick', id: alone }), requests: asked(lead) };
    case 'accessCompanion': {
      const just = settled(
        run({ ...picked, pop: { kind: 'short', id: table } }, { type: 'seatJust' }),
      );
      const left = just.tray.find((p) => p.lead === `Guest of ${lead}`);
      const first = {
        ...just,
        trayOpen: m.trayOpen,
        tray: [...(left == null ? [] : [left]), ...just.tray.filter((p) => p !== left)],
      };
      return { ...run(first, { type: 'pick', id: left?.id ?? '' }), requests: asked(lead) };
    }
    case 'accessTable':
      return { ...both, requests: asked(lead) };
    case 'accessLongSeated':
      return { ...both, requests: asked(lead, true) };
    case 'accessReadOnly':
      return { ...both, chair: null, readOnly: true, people: [FOLAKE], requests: asked(lead) };
  }
}

function withNobodyComing(m: Seating): Seating {
  return {
    ...m,
    tray: [],
    items: m.items.map((it) => ({
      ...it,
      chairs: it.chairs.map((c) =>
        c.state === 'taken' || c.state === 'held' ? { state: 'empty' as const, who: null } : c,
      ),
    })),
  };
}

function settled(m: Seating): Seating {
  return { ...m, undo: null, bar: null, lit: [], save: 'saved', held: true };
}

/** Offline as the connection dropping leaves it, so a state opened offline and one that drops show the same (sc-5034). */
const offline = (m: Seating): Seating => run(m, { type: 'offline' });

/** Add a section, half typed: the name a dropped connection must not lose (#154413). */
function windowSi(b: Seating): Seating {
  return run(run(b, { type: 'arrange', shows: 'sectionAdd' }), {
    type: 'sectionName',
    name: 'Window si',
  });
}

function tablet(state: SeatingState, b: Seating): Seating {
  const t10Down = moved(b, 't10', { y: 1380 });
  const seat = { ...b, tab: 'Seat' as const };
  const kwame = run(seat, { type: 'pick', id: 'kwame' });
  const lucia = run(seat, { type: 'pick', id: 'lucia' });
  const kwameSeated = run(kwame, { type: 'seatAt', id: 't8' });
  const room = run(b, { type: 'arrange', shows: 'roomSettings' });
  const stageEdit = run(b, { type: 'arrange', shows: 'sectionEdit', key: 'stage' });
  const rowB = added(
    b,
    { id: 'rowB', kind: 'row', name: 'Row B', label: 'B', x: 1590, spacing: 50 },
    10,
  );
  const seat1 = added(b, { id: 'seat1', kind: 'single', name: 'Seat 1' }, 1);
  const t11 = added(b, { id: 't11', kind: 'round', name: 'Table 11', d: 180 }, 10);
  switch (state) {
    case 'noPlan':
      return { ...b, load: 'noPlan', people: [] };
    case 'startBlank':
    case 'startRange':
      return {
        ...b,
        load: 'start',
        people: [],
        start:
          state === 'startBlank'
            ? { name: ROOM.name, width: '24', length: '', errors: { length: W.enterLength } }
            : { name: ROOM.name, width: '24', length: '1.5', errors: { length: W.roomRange } },
      };
    case 'newPlan':
      return {
        ...b,
        items: [],
        sections: [],
        people: [],
        bar: { kind: 'tint', words: W.firstTable },
      };
    case 'loading':
    case 'failed':
      return { ...b, load: state, people: [] };
    case 'readOnly':
      return { ...b, readOnly: true, people: [FOLAKE] };
    case 'offline':
    case 'backOnline':
      return { ...offline(b), comingBack: state === 'backOnline' };
    case 'offlineNoPlan':
      return offline({ ...b, load: 'noPlan' });
    case 'offlineStart':
      return offline({
        ...b,
        load: 'start',
        start: { name: ROOM.name, width: '24', length: '', errors: {} },
      });
    case 'offlineRoom':
      return offline({ ...room, roomDraft: { ...room.roomDraft, width: '26' } });
    case 'layCard':
    case 'layCardNone':
    case 'layFrom':
    case 'layFromChosen':
    case 'layFromNothing':
    case 'layFromNone':
    case 'layFromDeleted':
    case 'layFromFailed':
    case 'layUseFailed':
    case 'layFromOffline':
    case 'layFromDrops':
    case 'layFromFeet':
    case 'layFromLong':
    case 'layConflict':
    case 'layUsed':
      return fromLayouts(state, b);
    case 'offlineSectionDrops':
      return { ...windowSi(b), goingOff: true };
    case 'offlineSectionBack':
      return { ...offline(windowSi(b)), comingBack: true };
    case 'offlineSectionEdit':
      return offline(stageEdit);
    case 'offlineDeletePlan':
      return offline({ ...room, ask: { kind: 'deletePlan' } });
    case 'zoomOut':
      return { ...b, zoom: at(0.2, 1200, 900) };
    case 'corner':
      return chosen(b, 't4', { chair: 8, zoom: at(1, 1785, 620) });
    case 'roomSettings':
      return room;
    case 'shrinkRefused':
      return run(room, { type: 'roomDraft', key: 'width', text: '20' }, { type: 'roomApply' });
    case 'deletePlan':
      return { ...room, ask: { kind: 'deletePlan' } };
    case 'roomChanged':
      return {
        ...room,
        people: BOTH,
        fields: { ...NO_FIELDS, changedBy: say.justChanged(PRIYA.name) },
      };
    case 'usCustomary':
      return field(
        chosen({ ...b, units: 'us' }, 't4'),
        'Across',
        '85′ 6″',
        say.outsideRoom('Table 4'),
      );
    case 'sectionAdd':
    case 'sectionKeysUp':
    case 'sectionTaken':
    case 'sectionBlank': {
      const form = run(b, { type: 'arrange', shows: 'sectionAdd' });
      const name = {
        sectionAdd: 'Window side',
        sectionKeysUp: 'Window side',
        sectionTaken: 'Stage side',
        sectionBlank: '',
      }[state];
      const typed = run(form, { type: 'sectionName', name });
      if (state === 'sectionKeysUp')
        return { ...typed, sectionForm: { ...typed.sectionForm, keysUp: true } };
      return state === 'sectionAdd' ? typed : run(typed, { type: 'sectionAdd' });
    }
    case 'sectionLimit': {
      const more = Array.from({ length: 27 }, (_, i) => ({
        key: `s${i + 4}`,
        name: `Section ${i + 4}`,
        colour: COLOURS[(i + 3) % COLOURS.length]?.[0] ?? 'Blue',
      }));
      return run(
        { ...b, sections: [...SECTIONS, ...more] },
        { type: 'arrange', shows: 'sectionAdd' },
      );
    }
    case 'sectionEdit':
      return {
        ...run(stageEdit, { type: 'sectionColour', colour: 'Wine' }),
        lit: ['t1', 't2', 't3', 't4', 't5'],
        save: 'saved',
      };
    case 'sectionDelete':
      return { ...stageEdit, ask: { kind: 'deleteSection', key: 'stage' } };
    case 'sectionDeleteRows': {
      const quiet = run(
        {
          ...b,
          sections: [...b.sections, { key: 'quiet', name: 'Quiet corner', colour: 'Blue' }],
          items: b.items.map((it) =>
            it.id === 'rowA' || it.id === 'door' ? { ...it, sec: 'quiet' } : it,
          ),
        },
        { type: 'arrange', shows: 'sectionEdit', key: 'quiet' },
      );
      return { ...quiet, ask: { kind: 'deleteSection', key: 'quiet' } };
    }
    case 'sectionDeleteEmpty': {
      const quiet = run(
        {
          ...b,
          sections: [...b.sections, { key: 'quiet', name: 'Quiet corner', colour: 'Blue' }],
        },
        { type: 'arrange', shows: 'sectionEdit', key: 'quiet' },
      );
      return { ...quiet, ask: { kind: 'deleteSection', key: 'quiet' } };
    }
    case 'sparse':
      return {
        ...b,
        items: b.items.filter((it) => it.id === 't1'),
        sections: [SECTIONS[0] ?? { key: 'stage', name: 'Stage side', colour: 'Plum' }],
      };
    case 'addMenu':
      return { ...b, pop: { kind: 'addMenu' } };
    case 'placing':
      return {
        ...run(b, { type: 'startPlacing', kind: 'round' }),
        ghost: itemOf(t11, 't11'),
        save: 'saving',
      };
    case 'placingFree':
      return {
        ...run(b, { type: 'snap' }, { type: 'startPlacing', kind: 'round' }),
        ghost: itemOf(t11, 't11'),
        save: 'saving',
      };
    case 'placed':
      return chosen(t11, 't11', { fields: { ...NO_FIELDS, added: say.added('Table 11') } });
    case 'rect':
      return chosen(b, 't9');
    case 'head':
      return chosen(b, 'top');
    case 'cocktail':
      return chosen(b, 'bar1');
    case 'shapeChanged':
      return settled(
        run(chosen(b, 't10'), { type: 'choose', field: 'Shape', value: 'Rectangular' }),
      );
    case 'squeeze':
      return settled(
        run(
          chosen(b, 't10'),
          { type: 'draft', key: 'Diameter', text: '150' },
          { type: 'apply', key: 'Diameter' },
        ),
      );
    case 'nameTaken':
      return run(
        chosen(b, 't10'),
        { type: 'draft', key: 'Name', text: 'Table 2' },
        { type: 'apply', key: 'Name' },
      );
    case 'belowSeated':
      return run(
        chosen(b, 't4'),
        { type: 'draft', key: 'Seats', text: '6' },
        { type: 'apply', key: 'Seats' },
      );
    case 'fieldBlank':
      return run(
        chosen(b, 't10'),
        { type: 'draft', key: 'Name', text: '' },
        { type: 'apply', key: 'Name' },
      );
    case 'seatsRange':
      return run(
        chosen(b, 't10'),
        { type: 'draft', key: 'Seats', text: '40' },
        { type: 'apply', key: 'Seats' },
      );
    case 'sizeRange':
      return run(
        chosen(b, 't10'),
        { type: 'draft', key: 'Diameter', text: '1200' },
        { type: 'apply', key: 'Diameter' },
      );
    case 'notNumber':
      return run(
        chosen(b, 't9'),
        { type: 'draft', key: 'Width', text: 'two metres' },
        { type: 'apply', key: 'Width' },
      );
    case 'endsRange':
      return run(
        chosen(b, 't9'),
        { type: 'draft', key: 'Ends', text: '10' },
        { type: 'apply', key: 'Ends' },
      );
    case 'chair':
      return chosen(b, 't4', { chair: 8, zoom: at(0.75, 1590, 620) });
    case 'unusable':
      return settled(
        run(chosen(b, 't4', { chair: 8, zoom: at(0.75, 1590, 620) }), {
          type: 'mark',
          id: 't4',
          chair: 8,
        }),
      );
    case 'unusableRefused':
      return run(chosen(b, 't4', { chair: 1, zoom: at(0.75, 1590, 620) }), {
        type: 'mark',
        id: 't4',
        chair: 1,
      });
    case 'duplicated': {
      const copy = added(
        b,
        { ...(itemOf(b, 't4') as Item), id: 't11', name: 'Table 11', x: 1200, y: 1440 },
        10,
      );
      return chosen(copy, 't11', {
        fields: { ...NO_FIELDS, added: say.copied('Table 11', 'Table 4') },
      });
    }
    case 'deleteTable':
      return chosen(b, 't4', { ask: { kind: 'deleteItem', id: 't4' } });
    case 'deleteEmpty':
      return chosen(b, 't10', { ask: { kind: 'deleteItem', id: 't10' } });
    case 'tableChanged':
      return chosen(b, 't7', {
        people: BOTH,
        rings: { t7: [{ who: PRIYA }] },
        fields: { ...NO_FIELDS, changedBy: say.tableChanged(PRIYA.name) },
      });
    case 'rowChanged':
      return chosen(b, 'rowA', {
        people: BOTH,
        rings: { rowA: [{ who: PRIYA }] },
        fields: { ...NO_FIELDS, changedBy: say.rowChanged(PRIYA.name) },
      });
    case 'seatChanged':
      return chosen(b, 'door', {
        people: BOTH,
        rings: { door: [{ who: PRIYA }] },
        fields: { ...NO_FIELDS, changedBy: say.seatChanged(PRIYA.name) },
      });
    case 'rowAdded':
      return chosen(rowB, 'rowB', { fields: { ...NO_FIELDS, added: say.rowAdded('B', 10) } });
    case 'rowTurned':
      return chosen(moved(b, 'rowA', { rot: 15 }), 'rowA', { chair: 3, zoom: at(1, 560, 1400) });
    case 'rowLabelTaken':
      return run(
        chosen(rowB, 'rowB'),
        { type: 'draft', key: 'Label', text: 'A' },
        { type: 'apply', key: 'Label' },
      );
    case 'rowBelowSeated':
      return run(
        chosen(b, 'rowA'),
        { type: 'draft', key: 'Seats', text: '3' },
        { type: 'apply', key: 'Seats' },
      );
    case 'deleteRow':
      return chosen(b, 'rowA', { ask: { kind: 'deleteItem', id: 'rowA' } });
    case 'seatAdded':
      return chosen(seat1, 'seat1', { fields: { ...NO_FIELDS, added: say.added('Seat 1') } });
    case 'seatNameTaken':
      return run(
        chosen(seat1, 'seat1'),
        { type: 'draft', key: 'Name', text: 'By the door' },
        { type: 'apply', key: 'Name' },
      );
    case 'drag':
      return chosen(t10Down, 't10', {
        ghost: itemOf(b, 't10'),
        zoom: at(0.5, 1800, 1200),
        tip: { words: say.where('19.80 m', '13.80 m'), at: { x: 1980, y: 1380 } },
        save: 'saving',
      });
    case 'dragRight':
      return chosen(moved(b, 't5', { x: 2260 }), 't5', {
        ghost: itemOf(b, 't5'),
        zoom: byWall(0.3, 2260, 620, { right: BY_WALL }),
        tip: { words: say.where('22.60 m', '6.20 m'), at: { x: 2260, y: 620 } },
        save: 'saving',
      });
    case 'dragBottom':
      return chosen(moved(b, 't10', { y: 1660 }), 't10', {
        ghost: itemOf(b, 't10'),
        zoom: byWall(0.3, 1980, 1660, { bottom: BY_WALL }),
        tip: { words: say.where('19.80 m', '16.60 m'), at: { x: 1980, y: 1660 } },
        save: 'saving',
      });
    case 'dragCorner':
      return chosen(moved(b, 't10', { x: 2260, y: 1660 }), 't10', {
        ghost: itemOf(b, 't10'),
        zoom: byWall(0.3, 2260, 1660, { right: BY_WALL, bottom: BY_WALL }),
        tip: { words: say.where('22.60 m', '16.60 m'), at: { x: 2260, y: 1660 } },
        save: 'saving',
      });
    case 'resizeRight':
      return chosen(moved(b, 't9', { x: 2180, y: 1380, w: 400 }), 't9', {
        zoom: byWall(0.5, 2380, 1380, { right: BY_WALL }),
        tip: { words: say.widthTip('400 cm'), at: { x: 2380, y: 1380 } },
        save: 'saving',
      });
    case 'resize':
      return chosen(moved(b, 't9', { w: 300 }), 't9', {
        zoom: at(0.5, 1590, 1020),
        tip: { words: say.widthTip('300 cm'), at: { x: 1740, y: 1020 } },
        save: 'saving',
      });
    case 'turn':
      return chosen(moved(b, 't9', { rot: 15 }), 't9', {
        zoom: at(0.5, 1590, 1020),
        save: 'saving',
      });
    case 'overlap':
      return chosen(moved(b, 't9', { x: 1440, rot: 15 }), 't9', {
        ghost: itemOf(b, 't9'),
        zoom: at(0.5, 1420, 1000),
      });
    case 'wall':
      return chosen(moved(b, 't5', { x: 2260 }), 't5', {
        zoom: at(0.5, 2050, 620),
        tip: { words: '22.60 m across', at: { x: 2260, y: 620 } },
        save: 'saving',
      });
    case 'acrossRefused':
      return run(
        chosen(b, 't5'),
        { type: 'draft', key: 'Across', text: '23.5' },
        { type: 'apply', key: 'Across' },
      );
    case 'keysUp':
      return field(chosen(b, 't5'), 'Across', '20.8', null);
    case 'saving':
      return chosen(t10Down, 't10', { save: 'saving' });
    case 'retrying':
    case 'notSaved':
      return chosen(t10Down, 't10', {
        save: state === 'retrying' ? 'retry' : 'failed',
        presence: 'reconnecting',
        people: [],
      });
    case 'stepRefused':
      return chosen(moved(b, 't8', { y: 980 }), 't8', {
        rings: { t8: [{ who: PRIYA }] },
        people: BOTH,
        bar: { kind: 'amber', words: say.stepRefused(PRIYA.name, 'Table 8') },
      });
    case 'presenceChose':
      return { ...b, rings: { t7: [{ who: PRIYA }] } };
    case 'presenceBoth':
      return chosen(b, 't7', { rings: { t7: [{ who: PRIYA }] }, people: BOTH });
    case 'presenceChoseFit':
      return { ...b, rings: { t7: [{ who: PRIYA }] }, zoom: at(0.26, 810, 900) };
    case 'presenceBothFit':
      return chosen(b, 't7', {
        rings: { t7: [{ who: PRIYA }] },
        people: BOTH,
        zoom: at(0.26, 810, 900),
      });
    case 'presenceSix':
      return {
        ...b,
        people: [...SIX],
        rings: { t7: [{ who: PRIYA }], t2: [{ who: ANA }], t9: [{ who: JULIEN }] },
        pop: { kind: 'people' },
      };
    case 'presenceViewer':
      return { ...b, people: BOTH, rings: { t2: [{ who: SADE }] } };
    case 'presenceSeatTables':
      return { ...b, view: 'Tables', people: [JULIEN], rings: ON_SEAT };
    case 'presenceSeatList':
      return {
        ...b,
        view: 'List',
        listTab: 'All',
        listOpen: 't9',
        people: [JULIEN],
        rings: ON_SEAT,
      };
    case 'presenceTwoTables':
      return { ...b, view: 'Tables', people: FIVE, rings: TWO };
    case 'presenceTwoList':
      return { ...b, view: 'List', listTab: 'All', people: FIVE, rings: TWO };
    case 'presenceFiveTables':
      return {
        ...b,
        view: 'Tables',
        people: [...FIVE, ...NEXT_FOUR, ...ABOVE_FOUR],
        rings: {
          t9: FIVE.map((who) => ({ who })),
          t10: NEXT_FOUR.map((who) => ({ who })),
          t6: ABOVE_FOUR.map((who) => ({ who })),
        },
      };
    case 'presenceChairFive':
      return {
        ...b,
        view: 'Tables',
        people: [...FIVE, ...ABOVE_FOUR.slice(0, 2)],
        rings: {
          t9: FIVE.map((who) => ({ who, seat: 0 })),
          t6: ABOVE_FOUR.slice(0, 2).map((who) => ({ who })),
        },
      };
    case 'presenceBothTables':
      return chosen(b, 't7', { view: 'Tables', rings: { t7: [{ who: PRIYA }] }, people: BOTH });
    case 'presenceStack':
      return { ...b, people: STACKED_PEOPLE, rings: STACKED };
    case 'presenceStackOut':
      return { ...b, people: STACKED_PEOPLE, rings: STACKED, zoom: at(0.2, 1200, 900) };
    case 'presenceStackSeat':
      return { ...b, people: STACKED_PEOPLE, rings: STACKED, zoom: at(0.375, 1590, 760) };
    case 'presenceStackChosen':
      return chosen(b, 't4', { people: STACKED_PEOPLE, rings: STACKED });
    case 'presenceStackWall':
      return { ...moved(b, 't2', { y: 130 }), people: STACKED_PEOPLE, rings: BY_THE_WALL };
    case 'reconnecting':
      return { ...b, presence: 'reconnecting', people: [] };
    case 'left':
      return { ...b, people: [SADE], spoken: say.left(PRIYA.name) };
    case 'arriving':
      return chosen(moved(b, 't9', { x: 1700, y: 1180 }), 't4', {
        rings: { t9: [{ who: PRIYA }] },
      });
    case 'tapChooses':
      return chosen(b, 't4', { zoom: at(0.375, 1590, 820) });
    case 'sectionChosen':
      return chosen(b, 't7');
    case 'sectionNone':
      return chosen(moved(b, 't7', { sec: null }), 't7');
    case 'sectionNames':
      return { ...b, sections: NAMED_SECTIONS };
    case 'sectionNamesView':
      return { ...b, sections: NAMED_SECTIONS, readOnly: true, people: [FOLAKE] };
    case 'sectionLong':
      return chosen(
        {
          ...b,
          sections: b.sections.map((s) => (s.key === 'garden' ? { ...s, name: LONG_SECTION } : s)),
        },
        't7',
      );
    case 'seat':
      return seat;
    case 'householdWithout':
    case 'householdPlaceLeft':
      return household(seat, state === 'householdPlaceLeft');
    case 'companionsLeft':
      return companionsLeft(seat);
    case 'picked':
      return kwame;
    case 'seated':
      return { ...kwameSeated, held: true };
    case 'apart':
      return run(settled(kwameSeated), { type: 'pick', id: 'ines' }, { type: 'seatAt', id: 't9' });
    case 'full':
      return run(lucia, { type: 'seatAt', id: 't1' });
    case 'short':
      return run(seat, { type: 'pick', id: 'amaka' }, { type: 'seatAt', id: 't4' });
    case 'swap':
      return {
        ...lucia,
        zoom: at(0.75, 1590, 620),
        pop: { kind: 'swap', id: 't4', chair: 2 },
      };
    case 'race':
      return { ...lucia, people: BOTH, bar: { kind: 'amber', words: say.race('Lucía Ortega') } };
    case 'raceSeated':
      return raceSeated({ ...lucia, people: BOTH }, 't8');
    case 'undoRefused':
      return {
        ...kwameSeated,
        people: BOTH,
        lit: [],
        bar: { kind: 'amber', words: W.undidRefused },
        undo: null,
      };
    case 'tableGuests':
      return { ...seat, sheet: { kind: 'table', id: 't4' }, chair: 1 };
    case 'moveAll':
      return { ...seat, sheet: { kind: 'move', id: 't4', chair: 1 }, chair: 1 };
    case 'emptyTable':
      return { ...seat, sheet: { kind: 'table', id: 't10' } };
    case 'everyoneSeated':
      return settled(seatEveryone(seat));
    case 'nobodyComing':
      return settled(withNobodyComing(seat));
    case 'noMatch':
      return { ...seat, search: 'Olu' };
    case 'notSureYet':
      return { ...seat, showNotYet: true };
    case 'tables':
      return { ...seat, view: 'Tables' };
    case 'tablesPicked':
      return { ...kwame, view: 'Tables' };
    case 'list':
      return { ...seat, view: 'List' };
    case 'listOpen':
      return { ...kwame, view: 'List', listOpen: 't8' };
    case 'listNames':
      return { ...seat, view: 'List', listTab: 'All', items: [...seat.items, ...longNameItems()] };
    case 'listSwap':
      return { ...lucia, view: 'List', listOpen: 't4' };
    case 'listChair':
      return { ...seat, view: 'List', listOpen: 't4', chair: 1 };
    case 'accessPicked':
    case 'accessPickedLow':
    case 'accessPickedOne':
    case 'accessPickedNone':
    case 'accessCompanion':
    case 'accessNone':
    case 'accessTable':
    case 'accessLong':
    case 'accessLongSeated':
    case 'accessReadOnly':
    case 'accessNoGuests':
      return accessStates(state, seat, 'kwame', 'lucia', 't10', (now) => ({
        ...now,
        view: 'List',
        listTab: 'All',
        listOpen: 't10',
        chair: 1,
      }));
    case 'guestSeat':
    case 'guestCanView':
    case 'changePlan':
    case 'changePlanNear':
    case 'changeTables':
    case 'changeList':
      return fromDetails(state, { ...settled(kwameSeated), tab: 'Arrange' });
    case 'listAllOpen':
      return { ...kwame, view: 'List', listTab: 'All', listOpen: 't3' };
    case 'listAllChair':
      return { ...seat, view: 'List', listTab: 'All', listOpen: 't1', chair: 0 };
    case 'listRefused':
      return run(
        { ...seat, view: 'List', listOpen: 't4', chair: 1 },
        { type: 'mark', id: 't4', chair: 1 },
      );
    case 'listRaceSeated':
      return raceSeated({ ...lucia, view: 'List', listOpen: 't8', people: BOTH }, 't8');
    case 'listReadOnly':
      return { ...seat, view: 'List', listOpen: 't4', readOnly: true, people: [FOLAKE] };
    case 'listShort':
      return run(
        { ...seat, view: 'List' },
        { type: 'pick', id: 'amaka' },
        { type: 'seatAt', id: 't4' },
      );
    case 'liveListOpen':
      return colleagueSeats({ ...seat, view: 'List', listOpen: 't4' }, 'kwame', 't8');
    case 'liveListLeaves':
      return colleagueSeats({ ...seat, view: 'List', listOpen: 't6' }, 'lucia', 't6');
    default:
      return common(state, b);
  }
}

const LONG_SECTION = 'Garden-side conservatory tables';
const NAMED_SECTIONS: Seating['sections'] = [
  { key: 'garden', name: 'Garden side', colour: 'Teal' },
  { key: 'stage', name: LONG_SECTION, colour: 'Plum' },
  { key: 'bar', name: 'Terrasse côté jardin', colour: 'Olive' },
  { key: 'word', name: 'Gartenterrassenhochzeitsbereich', colour: 'Blue' },
];
const LONG_TABLE = 'Table by the long window onto the garden';

/** A colleague seated the picked guest, then someone took the chair tapped: the pick stays on their own chair, Being moved, and the refusal says where they are (sc-145506). */
function raceSeated(picked: Seating, at: string): Seating {
  const party = partyOf(picked, picked.picked);
  const seated = run(picked, { type: 'seatAt', id: at });
  const it = itemOf(seated, at);
  const chair = it?.chairs.findIndex((c) => c.who === party?.lead) ?? -1;
  if (party == null || it == null || chair < 0) return picked;
  return {
    ...seated,
    picked: `seat:${at}:${chair}`,
    undo: null,
    lit: [],
    bar: { kind: 'amber', words: say.raceSeated(party.lead, it.name) },
  };
}

/** A colleague seats a party while the plan is open, and it lands live a moment after the state opens (sc-5034). */
function colleagueSeats(m: Seating, party: string, at: string): Seating {
  return { ...m, people: [PRIYA], incoming: { party, at } };
}

function common(state: SeatingState, b: Seating): Seating {
  const print = { ...b, sheet: { kind: 'print' as const } };
  switch (state) {
    case 'print':
      return print;
    case 'printLetter':
      return { ...print, country: 'US', paper: sheetPaper('US') };
    case 'printImage':
      return { ...print, preparing: 'Floor plan', printAs: 'png' };
    case 'printPreparing':
      return { ...print, preparing: 'Table cards' };
    case 'printDone':
      return { ...b, bar: { kind: 'white', words: say.ready('Table cards'), glyph: 'tick' } };
    case 'printFailed':
      return { ...print, printFailed: 'Table cards' };
    case 'printReadOnly':
      return { ...print, readOnly: true, people: [FOLAKE] };
    case 'printOffline':
      return { ...print, offline: true, people: [] };
    case 'guestSeat':
      return { ...b, guest: 'seat' };
    case 'guestNoSeat':
      return { ...b, guest: 'noSeat' };
    case 'guestCanView':
      return { ...b, guest: 'seat', readOnly: true, people: [FOLAKE] };
    default:
      return b;
  }
}

/** sc-145124: on a tablet, Kwame Mensah seated at Table 8 opens his details, then Change picks him on the view the device kept, the Floor plan when none. */
function fromDetails(state: SeatingState, seated: Seating): Seating {
  const details = { ...seated, guest: 'seat' as const };
  const change = (view: ViewName): Seating => {
    const pick = seatOf(seated, KWAME);
    return pick == null
      ? details
      : run(
          { ...details, view },
          { type: 'fromGuest', pick: seatedId(pick.item, pick.chair), seated: true },
        );
  };
  switch (state) {
    case 'guestCanView':
      return { ...details, readOnly: true, people: [FOLAKE] };
    case 'changePlan':
      return change('Floor plan');
    case 'changePlanNear':
      return { ...change('Floor plan'), zoom: at(0.75, 1200, 1020) };
    case 'changeTables':
      return change('Tables');
    case 'changeList':
      return change('List');
    default:
      return details;
  }
}

/** Start from a layout on the tablet (sc-158852): the card, the list and each refusal, each the moment after the press. */
function fromLayouts(state: SeatingState, b: Seating): Seating {
  const card = { ...b, load: 'noPlan' as const, people: [] };
  const open = run(card, { type: 'openLayouts' });
  const chosen = run(open, { type: 'chooseLayout', id: 'lay-garden' });
  const meanwhile = (m: Seating, change: Partial<Meanwhile>): Seating => ({
    ...m,
    layouts: { ...m.layouts, meanwhile: { ...m.layouts.meanwhile, ...change } },
  });
  const theirs = { room: b.room, items: b.items, sections: b.sections };
  switch (state) {
    case 'layCardNone':
      return { ...card, layouts: layoutPick([]) };
    case 'layFrom':
      return open;
    case 'layFromChosen':
      return chosen;
    case 'layFromNothing':
      return run(open, { type: 'useLayout' });
    case 'layFromNone':
      return run({ ...card, layouts: layoutPick([]) }, { type: 'openLayouts' });
    case 'layFromDeleted':
      return run(meanwhile(chosen, { gone: 'lay-garden' }), { type: 'useLayout' });
    case 'layFromFailed':
      return { ...open, layouts: { ...open.layouts, listed: 'failed' } };
    case 'layUseFailed':
      return run(meanwhile(chosen, { fails: true }), { type: 'useLayout' });
    case 'layFromOffline':
      return offline(chosen);
    case 'layFromDrops':
      return { ...chosen, goingOff: true };
    case 'layFromFeet':
      return { ...chosen, units: 'us', country: 'US', paper: sheetPaper('US') };
    case 'layFromLong':
      return run(
        { ...card, layouts: layoutPick(withLongName()) },
        { type: 'openLayouts' },
        {
          type: 'chooseLayout',
          id: 'lay-long',
        },
      );
    case 'layConflict':
      return run(meanwhile(chosen, { plan: theirs }), { type: 'useLayout' });
    case 'layUsed':
      return run(chosen, { type: 'useLayout' });
    default:
      return card;
  }
}

function phone(state: SeatingState, b: Seating): Seating {
  const open = { ...b, trayOpen: true };
  const picked = run(open, { type: 'pick', id: 'joaquin' });
  const seated = { ...run(picked, { type: 'seatAt', id: 't8' }), trayOpen: false };
  const t8 = { ...b, sheet: { kind: 'table' as const, id: 't8' } };
  switch (state) {
    case 'noPlan':
    case 'loading':
    case 'failed':
      return { ...b, load: state };
    case 'offlineNoPlan':
      return { ...b, load: 'noPlan', offline: true };
    case 'layCard':
    case 'layCardNone':
    case 'layFrom':
    case 'layFromChosen':
    case 'layFromNothing':
    case 'layFromNone':
    case 'layFromDeleted':
    case 'layFromFailed':
    case 'layUseFailed':
    case 'layFromOffline':
    case 'layFromDrops':
    case 'layFromFeet':
    case 'layFromLong':
    case 'layConflict':
    case 'layUsed':
      return { ...b, load: 'noPlan' };
    case 'readOnly':
      return { ...b, readOnly: true };
    case 'offline':
    case 'backOnline':
      return { ...b, offline: true, comingBack: state === 'backOnline' };
    case 'seat':
      return open;
    case 'householdWithout':
    case 'householdPlaceLeft':
      return household(open, state === 'householdPlaceLeft');
    case 'companionsLeft':
      return companionsLeft(open);
    case 'picked':
      return picked;
    case 'seated':
      return seated;
    case 'undoRefused':
      return { ...seated, undo: null, bar: { kind: 'amber', words: W.undidRefused } };
    case 'full':
      return run({ ...picked, listTab: 'All' }, { type: 'seatAt', id: 'top' });
    case 'short':
      return run(picked, { type: 'seatAt', id: 't9' });
    case 'swap':
      return {
        ...picked,
        sheet: { kind: 'table', id: 't8' },
        ask: { kind: 'swap', id: 't8', chair: 7 },
      };
    case 'race':
      return { ...picked, bar: { kind: 'amber', words: say.race('Joaquín Ruiz') } };
    case 'raceSeated':
      return raceSeated(picked, 't8');
    case 'raceSeatedLong':
      return raceSeated(moved(picked, 't8', { name: LONG_TABLE }), 't8');
    case 'tableGuests':
      return { ...t8, chair: 1 };
    case 'moveAll':
      return { ...b, sheet: { kind: 'move', id: 't8', chair: 1 }, chair: 1 };
    case 'emptyTable':
      return { ...b, sheet: { kind: 'table', id: 't10' } };
    case 'chair':
      return { ...t8, chair: 9 };
    case 'unusable':
      return { ...run({ ...t8, chair: 9 }, { type: 'mark', id: 't8', chair: 9 }), save: 'saved' };
    case 'unusableRefused':
      return run({ ...t8, chair: 0 }, { type: 'mark', id: 't8', chair: 0 });
    case 'everyoneSeated':
      return settled(seatEveryone(b));
    case 'nobodyComing':
      return settled(withNobodyComing(b));
    case 'noMatch':
      return { ...open, search: 'Olu' };
    case 'notSureYet':
      return { ...open, showNotYet: true };
    case 'refresh':
      return { ...b, refreshing: true };
    case 'accessPicked':
    case 'accessPickedLow':
    case 'accessPickedOne':
    case 'accessPickedNone':
    case 'accessCompanion':
    case 'accessNone':
    case 'accessTable':
    case 'accessLong':
    case 'accessLongSeated':
    case 'accessReadOnly':
    case 'accessNoGuests':
      return accessStates(state, open, 'joaquin', 'marta', 't10', (now) => ({
        ...now,
        trayOpen: false,
        listTab: 'All',
        sheet: { kind: 'table', id: 't10' },
      }));
    default:
      return common(state, b);
  }
}

/** The planning sample on every layout, the phone's too, under the assistant's proposal (sc-147449): the web's chairs, so both demos propose the same seats. */
export function planningOf(state: SeatingState | null, layout: Layout): Seating {
  const b = { ...blank(layout), day: false, items: sampleItems(false), tray: sampleTray(false) };
  if (state == null || state === 'plan') return b;
  return { ...(layout === 'phone' ? phone(state, b) : tablet(state, b)), held: true };
}

/** The model a deep link opens on: the iPad's planning sample, or the iPhone's on the day (seating-a-spec §6). */
export function startOf(state: SeatingState | null, layout: Layout): Seating {
  const b = blank(layout);
  if (state == null || state === 'plan') return b;
  const m = layout === 'phone' ? phone(state, b) : tablet(state, b);
  return { ...m, held: true };
}

/** sc-177723 #185312: the Assistant a state's top carries when no screen around it holds one; companionsLeft's is closed, as the product's Seating. */
export function assistantFor(state: SeatingState | null) {
  return state === 'companionsLeft'
    ? { ...assistantStartOf('closed'), area: 'seating' as const }
    : null;
}
