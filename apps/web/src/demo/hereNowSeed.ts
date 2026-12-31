import {
  type Arrival,
  type Here,
  type HereLang,
  type HereLive,
  HAS_SEAT,
  NOT_WAITING,
  hereNow,
  herePick,
  inArrivalOrder,
  letIn,
  pickedParty,
  takenAt,
  trayWithout,
} from './hereNow.ts';
import type { HereState } from './hereNowStates.ts';
import { SW, firstFree, membersOf, say } from './seating.ts';
import { type Ui, pickWords, seated, seatedWords } from './seatingSeed.ts';

const HUGO = 'Hugo Lambert';
const KWAME = 'Kwame Mensah';
const KWAMES = say(SW.guestOf, { name: KWAME });
const TOBI = 'Tobi Adeoye';
const KEMI = 'Kemi Bassey';

const WALK_IN: Arrival = { name: KEMI, at: '18:03', party: 'kemi', group: null, reply: 'noReply' };
const SOPHIE: Arrival = {
  name: 'Sophie Laurent',
  at: '18:09',
  party: 'sophie',
  group: 'Work',
  reply: 'coming',
};

/** Seven on the day: one not sure yet, two parties, one who had said no, and a walk-in. */
const SEVEN: readonly Arrival[] = [
  { name: HUGO, at: '17:52', party: 'hugo', group: 'Work', reply: 'notSure' },
  { name: KWAME, at: '17:58', party: 'kwame', group: 'Friends', reply: 'coming' },
  { name: KWAMES, at: '17:58', party: 'kwame', group: 'Friends', reply: 'coming', unnamed: true },
  { name: TOBI, at: '18:01', party: 'tobi', group: null, reply: 'noReply', notComing: true },
  WALK_IN,
  { name: 'Inês Duarte', at: '18:06', party: 'ines', group: 'Friends', reply: 'coming' },
  { name: 'Rui Duarte', at: '18:06', party: 'ines', group: 'Friends', reply: 'coming' },
];

const NOBODY: Here = { arrivals: [], lang: 'en', offline: false, live: null };

/** Seating opens on Seat while somebody is in the group, and on Arrange otherwise. */
export function opened(ui: Ui): Ui {
  return { ...ui, tab: !ui.readOnly && hereNow(ui).length > 0 ? 'seat' : 'arrange' };
}

function onTheDay(ui: Ui, arrivals: readonly Arrival[], more: Partial<Here> = {}): Ui {
  const day = inArrivalOrder(arrivals).reduce<Ui>(letIn, { ...ui, here: NOBODY });

  return opened({ ...day, here: { ...NOBODY, arrivals: day.here?.arrivals ?? [], ...more } });
}

/** Everyone who said Coming has a chair, so only the undecided are left in Without a seat. */
function everyoneSeated(ui: Ui): Ui {
  return ui.tray
    .filter((party) => party.reply === 'coming')
    .reduce((now, party) => {
      const at = ['t10', 't8', 't4'].find(
        (id) =>
          firstFree(
            now.plan.items.find((item) => item.id === id)!,
            10,
          ).length >= membersOf(party).length,
      )!;
      const { plan, tray } = seated(now.plan, now.tray, party.id, at);

      return { ...now, plan, tray };
    }, ui);
}

function picking(ui: Ui, name: string): Ui {
  const party = pickedParty(ui, herePick(name));

  return party == null
    ? ui
    : {
        ...ui,
        picked: party.id,
        bar: { kind: 'tint', words: pickWords(party), does: 'pick' },
      };
}

function nextFree(ui: Ui, id: string) {
  const item = ui.plan.items.find((one) => one.id === id)!;

  return { table: item, chair: firstFree(item, 1)[0]! };
}

const seatsKemi = (ui: Ui): HereLive => {
  const { table, chair } = nextFree(ui, 't9');

  return { kind: 'seated', name: KEMI, table: table.id, chair };
};

const inLanguage = (ui: Ui, lang: HereLang) => onTheDay(ui, SEVEN, { lang });

export function hereSeedOf(ui: Ui, state: HereState): Ui {
  const full = () => everyoneSeated(ui);

  switch (state) {
    case 'hereNow':
      return onTheDay(ui, SEVEN);
    case 'hereWalkIn':
      return onTheDay(full(), [WALK_IN]);
    case 'herePicked':
      return picking(onTheDay(ui, SEVEN), KWAME);
    case 'hereNeeds':
      return {
        ...picking(onTheDay(ui, SEVEN), KWAME),
        requests: {
          [KWAME]: 'A chair with arms, and room beside it for crutches',
          [KWAMES]: 'Lip-reads, so a seat facing the speeches',
        },
      };
    case 'hereShort':
      return {
        ...picking(onTheDay(ui, SEVEN), KWAME),
        hover: 't6',
        pop: { kind: 'short', table: 't6', party: herePick(KWAME) },
      };
    case 'hereSeated': {
      const day = onTheDay(ui, SEVEN);
      const party = pickedParty(day, herePick(HUGO))!;
      const { table } = nextFree(day, 't9');

      return {
        ...day,
        plan: seated(day.plan, [party], party.id, table.id).plan,
        tray: trayWithout(day.tray, [HUGO]),
        hover: table.id,
        undo: { plan: day.plan, tray: day.tray },
        bar: { kind: 'undo', words: seatedWords(party, table.name, false), does: 'undo' },
      };
    }
    case 'hereArrives':
      return picking(onTheDay(ui, SEVEN, { live: { kind: 'arrives', who: SOPHIE } }), KWAME);
    case 'hereFirst':
    case 'hereTablesFirst':
      return {
        ...onTheDay(full(), [], { live: { kind: 'arrives', who: WALK_IN } }),
        view: state === 'hereFirst' ? 'plan' : 'tables',
      };
    case 'hereLast':
    case 'hereListLast': {
      const day = full();

      return {
        ...onTheDay(day, [WALK_IN], { live: seatsKemi(day) }),
        ...(state === 'hereListLast' && { view: 'list' as const, listTab: 'all' as const }),
      };
    }
    case 'hereTaken': {
      const day = picking(onTheDay(ui, SEVEN), HUGO);
      const { table, chair } = nextFree(day, 't9');

      return {
        ...day,
        plan: takenAt(day.plan, table.id, chair, 'Marta Silva'),
        tray: trayWithout(day.tray, ['Marta Silva']),
        bar: { kind: 'amber', words: say(SW.race, { name: HUGO }) },
      };
    }
    case 'hereHasSeat': {
      const day = onTheDay(ui, SEVEN);
      const { table, chair } = nextFree(day, 't7');

      return {
        ...day,
        plan: takenAt(day.plan, table.id, chair, KEMI),
        tray: trayWithout(day.tray, [KEMI]),
        bar: {
          kind: 'amber',
          words: say(HAS_SEAT, { name: KEMI, table: table.name, n: chair + 1 }),
        },
      };
    }
    case 'hereNotComing':
      return {
        ...onTheDay(
          ui,
          SEVEN.filter(({ name }) => name !== TOBI),
        ),
        bar: { kind: 'amber', words: say(NOT_WAITING, { name: TOBI }) },
      };
    case 'hereOffline':
      return onTheDay(ui, SEVEN, { offline: true });
    case 'hereView':
      return onTheDay({ ...ui, readOnly: true }, SEVEN);
    case 'hereFocus':
      return { ...onTheDay(ui, SEVEN), focus: herePick(HUGO) };
    case 'hereEs':
      return inLanguage(ui, 'es');
    case 'hereFr':
      return inLanguage(ui, 'fr');
    case 'herePt':
      return inLanguage(ui, 'pt');
  }
}
