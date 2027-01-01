import {
  type FloorKeptTap,
  type FloorRead,
  type HeldChoice,
  type ServiceCourseRead,
  type ServiceGuestRead,
  type ServiceOrderRead,
  type ServicePlateRead,
  type ServiceTableRead,
  type ServiceTrayRead,
  withKeptTaps,
} from '@soirely/domain';

import { CHIDI, DISH, HOT, IFEOMA, PASS, SADE, itemsOf, owedPlate } from './nextEvening.ts';

export type Tap =
  | { kind: 'mark'; tray: string; body: { plateId: string; item: string; mark: 'on' | 'notOn' } }
  | { kind: 'mark'; tray: string; body: { plateId: string; item: string; mark: 'bringAfter' } }
  | { kind: 'takeOff' | 'tick'; tray: string; plate: string }
  | { kind: 'check' | 'takeToTable' | 'allServed' | 'pauseTray' | 'carryOn'; tray: string }
  | { kind: 'sendBack'; plate: string; body: { reason: string } }
  | { kind: 'choice'; plate: string; body: { choice: HeldChoice } }
  | { kind: 'platesPerTrip'; body: { plates: number } };

export type Turn =
  | { kind: 'start'; tray: string; table: string; courseId: string; plates: readonly string[] }
  | { kind: 'leadPauses'; tray: string }
  | { kind: 'leadCarriesOn'; tray: string }
  | { kind: 'ready' | 'runsOut' | 'back'; item: string }
  | { kind: 'take' | 'done' | 'decline' | 'sadeTakes'; request: string }
  | { kind: 'answer' | 'leadChose'; guest: string; item: string; with: string | null }
  | { kind: 'gives'; tray: string; table: string; courseId: string; plates: readonly string[] };

export type Step = { id: number; at: string } & ({ tap: Tap } | { turn: Turn });

const pathOf = (tap: Tap) =>
  'tray' in tap
    ? `service/trays/${tap.tray}/plates/${'plate' in tap ? tap.plate : ''}`
    : `service/plates/${'plate' in tap ? tap.plate : ''}`;

const keptOf = (id: number, at: string, tap: Tap): FloorKeptTap => ({
  key: String(id),
  kind: tap.kind,
  path: pathOf(tap),
  body: 'body' in tap ? tap.body : {},
  tappedAt: at,
});

const onCourses = (
  floor: FloorRead,
  change: (course: ServiceCourseRead) => ServiceCourseRead,
): FloorRead => ({ ...floor, courses: floor.courses.map(change) });

const onTables = (
  floor: FloorRead,
  change: (table: ServiceTableRead) => ServiceTableRead,
): FloorRead => onCourses(floor, (course) => ({ ...course, tables: course.tables.map(change) }));

function onOrders(
  floor: FloorRead,
  change: (order: ServiceOrderRead, guest: ServiceGuestRead) => ServiceOrderRead,
): FloorRead {
  return onTables(floor, (table) => ({
    ...table,
    guests: table.guests.map((guest) =>
      guest.order == null ? guest : { ...guest, order: change(guest.order, guest) },
    ),
  }));
}

function onPlates(
  floor: FloorRead,
  change: (plate: ServicePlateRead) => ServicePlateRead,
): FloorRead {
  return onOrders(floor, (order) => ({
    ...order,
    ...change(order),
    owed: order.owed.map(change),
  }));
}

const onTray = (
  floor: FloorRead,
  id: string,
  change: (tray: ServiceTrayRead) => ServiceTrayRead,
): FloorRead =>
  onCourses(floor, (course) => ({
    ...course,
    trays: course.trays.map((tray) => (tray.id === id ? change(tray) : tray)),
  }));

export const platesIn = (floor: FloorRead): ServicePlateRead[] =>
  floor.courses.flatMap((course) =>
    course.tables.flatMap((table) =>
      table.guests.flatMap(({ order }) => (order == null ? [] : [order, ...order.owed])),
    ),
  );

const traysIn = (floor: FloorRead) => floor.courses.flatMap((course) => course.trays);

/** Bring after and To follow are one promise to the guest: what wasn't on the plate is owed from when the plate was served. */
function owes(was: FloorRead, now: FloorRead, at: string): FloorRead {
  const served = new Map(platesIn(was).map((plate) => [plate.id, plate.stage === 'served']));
  const marks = traysIn(now).flatMap((tray) => (tray.stops ?? []).flatMap((stop) => stop.marks));

  return onOrders(now, (order) => {
    const owing = [order, ...order.owed].flatMap((plate) => {
      if (plate.stage !== 'served' || served.get(plate.id) !== false) return [];
      const after = new Set([
        ...(plate.toFollow ?? []),
        ...marks
          .filter((mark) => mark.plateId === plate.id && mark.mark === 'bringAfter')
          .map((mark) => mark.item),
      ]);

      return plate.items
        .filter((item) => after.has(item.key))
        .map((item) => owedPlate(`${plate.id}.${item.key}`, plate.guestId, item, 'toFollow', at));
    });

    return owing.length === 0 ? order : { ...order, owed: [...order.owed, ...owing] };
  });
}

/** A plate sent back or taken off leaves its tray; a tray with nothing left to serve is done. */
function traysNow(floor: FloorRead): FloorRead {
  const plates = new Map(platesIn(floor).map((plate) => [plate.id, plate]));

  return onCourses(floor, (course) => ({
    ...course,
    trays: course.trays.map((tray) => {
      const on = tray.plates.filter((id) => plates.get(id)?.stage !== 'toServe');

      return {
        ...tray,
        plates: on,
        stops: (tray.stops ?? []).map((stop) => ({
          ...stop,
          marks: stop.marks.filter((mark) => on.includes(mark.plateId)),
        })),
        done: on.every((id) => plates.get(id)?.stage === 'served'),
      };
    }),
  }));
}

function tapped(floor: FloorRead, step: { id: number; at: string; tap: Tap }): FloorRead {
  const { tap } = step;
  const now = withKeptTaps(floor, [keptOf(step.id, step.at, tap)]);
  if (tap.kind === 'choice' && tap.body.choice === 'whatsReadyNow')
    return onOrders(now, (order) =>
      order.id === tap.plate
        ? { ...order, held: false, toFollow: order.holding, holding: [] }
        : order,
    );
  if (tap.kind === 'sendBack')
    return traysNow(
      onPlates(now, (plate) => (plate.id === tap.plate ? { ...plate, owedAt: step.at } : plate)),
    );

  return traysNow(owes(floor, now, step.at));
}

/** The Pass first, then the one kitchen; what follows is marked nowhere. */
function trayOf(
  floor: FloorRead,
  turn: Extract<Turn, { kind: 'start' | 'gives' }>,
  at: string,
): ServiceTrayRead {
  const plates = platesIn(floor).filter((plate) => turn.plates.includes(plate.id));
  const passed = floor.courses.flatMap(({ items }) =>
    items.filter(({ station }) => station?.id === PASS.id).map(({ key }) => key),
  );
  const atPass = ({ item }: { item: string }) => passed.includes(item);
  const marks = plates.flatMap((plate) =>
    plate.items
      .filter((item) => !(plate.toFollow ?? []).includes(item.key))
      .map((item) => ({ plateId: plate.id, item: item.key, mark: null })),
  );

  return {
    id: turn.tray,
    courseId: turn.courseId,
    table: turn.table,
    waiter: { ...CHIDI },
    plates: turn.plates.filter((id) => plates.some((plate) => plate.id === id)),
    done: false,
    stops: [
      { id: PASS.id, name: PASS.name, cooks: [], marks: marks.filter(atPass) },
      {
        id: HOT.id,
        name: HOT.name,
        cooks: [...HOT.cooks],
        marks: marks.filter((mark) => !atPass(mark)),
      },
    ],
    given: turn.kind === 'gives' ? { at, by: { ...IFEOMA } } : null,
  };
}

function chosen(
  order: ServiceOrderRead,
  turn: Extract<Turn, { kind: 'answer' | 'leadChose' }>,
  at: string,
): ServiceOrderRead {
  const instead = turn.with == null ? [] : itemsOf([turn.with]);
  const items = order.items.flatMap((item) => (item.key === turn.item ? instead : [item]));
  const holding = order.holding.filter((key) => key !== turn.item);

  return {
    ...order,
    items,
    holding,
    held: holding.length > 0,
    waitingForChoice: (order.waitingForChoice ?? []).filter((key) => key !== turn.item),
    replacements: [
      ...(order.replacements ?? []),
      {
        item: turn.item,
        with: turn.with,
        withName: turn.with == null ? null : (DISH[turn.with] ?? null),
        at,
        by: turn.kind === 'answer' ? CHIDI.name : IFEOMA.name,
        byGuest: turn.kind === 'answer',
        plates: [order.id],
      },
    ],
  };
}

function turned(floor: FloorRead, at: string, turn: Turn): FloorRead {
  switch (turn.kind) {
    case 'start':
    case 'gives': {
      const tray = trayOf(floor, turn, at);

      return onPlates(
        onCourses(floor, (course) =>
          course.course.id === turn.courseId
            ? { ...course, trays: [...course.trays, tray] }
            : course,
        ),
        (plate) =>
          tray.plates.includes(plate.id)
            ? {
                ...plate,
                stage: 'dishing',
                trayId: tray.id,
                steps: [
                  { stage: 'dishing', at, by: turn.kind === 'start' ? CHIDI.name : IFEOMA.name },
                ],
              }
            : plate,
      );
    }
    case 'leadPauses':
      return onTray(floor, turn.tray, (tray) => ({ ...tray, paused: { at, by: { ...IFEOMA } } }));
    case 'leadCarriesOn':
      return onTray(floor, turn.tray, (tray) => ({ ...tray, paused: null }));
    case 'back':
      return onCourses(itemNow(floor, turn.item, 'ready'), (course) => ({
        ...course,
        items: course.items.map((item) =>
          item.key === turn.item && item.asks != null
            ? {
                ...item,
                asks: item.asks.map((ask) =>
                  ask.ended == null ? { ...ask, ended: 'available' as const, endedAt: at } : ask,
                ),
              }
            : item,
        ),
      }));
    case 'runsOut':
      return onPlates(itemNow(floor, turn.item, 'runOut'), (plate) => ({
        ...plate,
        items: plate.items.map((item) =>
          item.key === turn.item ? { ...item, state: 'runOut' as const } : item,
        ),
      }));
    case 'ready': {
      const items = (plate: ServicePlateRead) =>
        plate.items.map((item) =>
          item.key === turn.item ? { ...item, state: 'ready' as const } : item,
        );
      const ready = itemNow(floor, turn.item, 'ready');

      return onOrders(ready, (order) => {
        const holding = order.holding.filter((key) => key !== turn.item);

        return {
          ...order,
          items: items(order),
          holding,
          held: holding.length > 0,
          owed: order.owed.map((plate) => ({ ...plate, items: items(plate) })),
        };
      });
    }
    case 'take':
    case 'sadeTakes': {
      const you = turn.kind === 'take';

      return onRequest(floor, turn.request, (one) => ({
        ...one,
        takenBy: { name: you ? CHIDI.name : SADE.name, you },
        takenAt: at,
        canTake: false,
        canDone: you,
        canDecline: you,
      }));
    }
    case 'done':
    case 'decline':
      return {
        ...floor,
        requests: (floor.requests ?? []).filter((one) => one.id !== turn.request),
      };
    case 'answer':
    case 'leadChose': {
      const ended = turn.kind === 'answer' ? 'answered' : 'leadChose';
      const asks = onCourses(floor, (course) => ({
        ...course,
        items: course.items.map((item) =>
          item.key === turn.item && item.asks != null
            ? {
                ...item,
                asks: item.asks.map((ask) =>
                  ask.guestId === turn.guest ? { ...ask, ended, endedAt: at } : ask,
                ),
              }
            : item,
        ),
      }));

      return onOrders(instead(asks, turn), (order) =>
        order.guestId === turn.guest ? chosen(order, turn, at) : order,
      );
    }
  }
}

const itemNow = (floor: FloorRead, key: string, state: 'ready' | 'runOut'): FloorRead =>
  onCourses(floor, (course) => ({
    ...course,
    items: course.items.map((item) =>
      item.key === key ? { ...item, state, readyIn: null } : item,
    ),
  }));

/** On a tray being filled the dish chosen instead takes the other's place, still to be marked. */
function instead(
  floor: FloorRead,
  turn: Extract<Turn, { kind: 'answer' | 'leadChose' }>,
): FloorRead {
  const plates = new Set(
    platesIn(floor)
      .filter((plate) => plate.guestId === turn.guest)
      .map((plate) => plate.id),
  );

  return onCourses(floor, (course) => ({
    ...course,
    trays: course.trays.map((tray) => ({
      ...tray,
      stops: (tray.stops ?? []).map((stop) => ({
        ...stop,
        marks: stop.marks.flatMap((mark) =>
          mark.item !== turn.item || !plates.has(mark.plateId)
            ? [mark]
            : turn.with == null
              ? []
              : [{ ...mark, item: turn.with, mark: null }],
        ),
      })),
    })),
  }));
}

const onRequest = (
  floor: FloorRead,
  id: string,
  change: (
    request: NonNullable<FloorRead['requests']>[number],
  ) => NonNullable<FloorRead['requests']>[number],
): FloorRead => ({
  ...floor,
  requests: (floor.requests ?? []).map((one) => (one.id === id ? change(one) : one)),
});

const canGo = (plate: ServicePlateRead) =>
  plate.stage === 'toServe' &&
  plate.trayId == null &&
  plate.items.every((item) => item.state === 'ready' || (plate.toFollow ?? []).includes(item.key));

function offered(floor: FloorRead): FloorRead {
  return onTables(floor, (table) => {
    const orders = table.guests.flatMap(({ order }) => (order == null ? [] : [order]));
    const owed = orders
      .flatMap((order) => order.owed)
      .concat(orders.filter((order) => order.owedReason != null))
      .filter(canGo)
      .sort((a, b) => (a.owedAt ?? '').localeCompare(b.owedAt ?? ''));

    return {
      ...table,
      plates: [
        ...owed,
        ...orders.filter((order) => order.owedReason == null && !order.held && leaves(order)),
      ],
    };
  });
}

/** An order goes as soon as it isn't held: a dish still being made is marked at the kitchen, and brought after. */
const leaves = (order: ServiceOrderRead) => order.stage === 'toServe' && order.trayId == null;

/** The floor as it stands after each step, so that taking one back takes back that one alone. */
export function floorAfter(before: FloorRead, steps: readonly Step[]): FloorRead {
  return offered(
    steps.reduce(
      (floor, step) => ('tap' in step ? tapped(floor, step) : turned(floor, step.at, step.turn)),
      before,
    ),
  );
}
