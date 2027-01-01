import type { ServiceRead, ServiceTray } from '@soirely/api-client';
import type { ItemMark, TapRefusal } from '@soirely/domain';

import { type Dish, TARIQ, isDish, plateOf, trayOf } from './stationEvening.ts';
import {
  type Eta,
  type Now,
  type Refused,
  elsewhere,
  inTime,
  isLinked,
  itemChanged,
  itemOf,
  ranOut,
  readAfresh,
  readsOf,
  settled,
  stated,
  stationNamed,
  trayChanged,
  without,
} from './stationNow.ts';

export const offline = (now: Now): Now =>
  now.held != null ? now : { ...now, held: now.server, offlineSince: now.at };

/** Why the server turns down what was kept: an Undo past its two minutes, or a dish somebody else has changed since. */
function refusalOf(now: Now, reads: readonly ServiceRead[], one: Now['kept'][number]) {
  const item = itemOf(reads, one.dish);
  const line: TapRefusal | null =
    one.does === 'undo' && !inTime(one.made, now.at)
      ? { kind: 'undoExpired' }
      : item != null && item.state !== one.expected
        ? { kind: 'itemNow', item: one.dish, state: item.state, by: item.changedBy }
        : null;

  return line;
}

/** What was pressed meanwhile is sent, in the order it was pressed. What is turned down leaves the dish as the server has it, and the box says so. */
export function online(now: Now): Now {
  if (now.held == null) return now;
  let reads = now.server;
  const box: Refused[] = [];
  const turnedDown = new Set<Dish>();
  for (const one of now.kept) {
    if (itemOf(reads, one.dish) == null || turnedDown.has(one.dish)) continue;
    const line = refusalOf(now, reads, one);
    if (line != null) {
      turnedDown.add(one.dish);
      box.push({ dish: one.dish, line });
      continue;
    }
    reads = itemChanged(
      one.dish,
      one.does === 'undo' ? () => one.made.was : stated(one.to, one.readyIn, now.at, now.you),
    )(reads);
  }
  const made = Object.fromEntries(
    Object.entries(now.made).filter(([dish]) => !turnedDown.has(dish as Dish)),
  );

  return settled({
    ...now,
    server: reads,
    held: null,
    offlineSince: null,
    kept: [],
    made,
    notes: {},
    box: [...now.box, ...box],
    choosing: now.choosing != null && turnedDown.has(now.choosing) ? null : now.choosing,
    writes: [
      ...now.writes,
      ...now.kept.map((one) =>
        one.does === 'undo' ? `undo.${one.dish}` : `mark.${one.dish}.${one.to}`,
      ),
    ],
  });
}

export const marksElsewhere = (now: Now, dish: Dish, to: 'ready' | 'preparing', eta: Eta = null) =>
  readAfresh(elsewhere(now, itemChanged(dish, stated(to, eta, now.at, TARIQ))));

/** Somebody else marks a dish run out: times that were open close, and the card says who it was. */
export function runsOutElsewhere(now: Now, dish: Dish): Now {
  const item = itemOf(readsOf(now), dish);
  const timed = now.held == null && (now.choosing === dish || item?.state === 'preparing');
  const next = readAfresh(elsewhere(now, ranOut(now, dish, TARIQ)));
  if (!timed) return next;

  return {
    ...next,
    choosing: now.choosing === dish ? null : now.choosing,
    made: without(now.made, dish),
    notes: isLinked(now, dish)
      ? now.notes
      : { ...now.notes, [dish]: { kind: 'ranOut', by: TARIQ } },
  };
}

const marked =
  (at: string, which: (plate: string, item: string) => ItemMark | null) =>
  (tray: ServiceTray): Partial<ServiceTray> => ({
    stops: tray.stops.map((stop) => ({
      ...stop,
      marks: stop.marks.map((one) => {
        const mark = one.mark == null ? which(one.plateId, one.item) : null;

        return mark == null ? one : { ...one, mark, at };
      }),
    })),
  });

/** The stations before this one have put on all they have, at `since`. */
export const trayArrives = (now: Now, table: number, since = now.at): Now =>
  readAfresh(
    elsewhere(
      now,
      trayChanged(
        trayOf(table),
        marked(since, (_, item) => (item === 'rolls' ? 'on' : null)),
      ),
    ),
  );

export const trayLeaves = (now: Now, table: number): Now =>
  readAfresh(
    elsewhere(
      now,
      trayChanged(
        trayOf(table),
        marked(now.at, () => 'on'),
      ),
    ),
  );

export const trayPaused = (now: Now, table: number): Now =>
  readAfresh(
    elsewhere(
      now,
      trayChanged(trayOf(table), ({ waiter }) => ({ paused: { at: now.at, by: waiter } })),
    ),
  );

export const trayCarriesOn = (now: Now, table: number): Now =>
  readAfresh(
    elsewhere(
      now,
      trayChanged(trayOf(table), () => ({ paused: null })),
    ),
  );

export const plateMarked = (now: Now, table: number, seat: number, to: ItemMark): Now =>
  readAfresh(
    elsewhere(
      now,
      trayChanged(
        trayOf(table),
        marked(now.at, (plate, item) =>
          plate === plateOf(table, seat) && isDish(item) ? to : null,
        ),
      ),
    ),
  );

/** An allergy recorded once the tray is already here. */
export const flagAdded = (now: Now, table: number, seat: number, allergen: string): Now =>
  readAfresh(
    elsewhere(now, (reads) =>
      reads.map((read) => ({
        ...read,
        tables: read.tables.map((one) => ({
          ...one,
          guests: one.guests.map((guest) =>
            guest.order?.id === plateOf(table, seat)
              ? {
                  ...guest,
                  flags: {
                    ...guest.flags,
                    allergens: [...new Set([...guest.flags.allergens, allergen])],
                  },
                }
              : guest,
          ),
        })),
      })),
    ),
  );

/** The floor lead gives one guest who waited for a dish something else, or their plate without it. */
export const leadChooses = (now: Now, dish: Dish): Now =>
  readAfresh(
    elsewhere(now, (reads) => {
      let chosen = false;

      return reads.map((read) => ({
        ...read,
        items: read.items.map((item) =>
          item.key === dish ? { ...item, waiting: Math.max(0, item.waiting - 1) } : item,
        ),
        tables: read.tables.map((table) => ({
          ...table,
          guests: table.guests.map((guest) => {
            if (chosen || guest.order?.waitingForChoice.includes(dish) !== true) return guest;
            chosen = true;
            const { order } = guest;
            const left = (keys: readonly string[]) => keys.filter((key) => key !== dish);

            return {
              ...guest,
              order: {
                ...order,
                items: order.items.filter((item) => item.key !== dish),
                holding: left(order.holding),
                held: left(order.holding).length > 0,
                waitingForChoice: left(order.waitingForChoice),
              },
            };
          }),
        })),
      }));
    }),
  );

export const leadMoves = (now: Now, to: string, aswell: boolean): Now =>
  settled({
    ...now,
    assigned: aswell ? [...now.assigned, to] : [to],
    stations: aswell ? [...now.stations, to] : [to],
    order: aswell ? now.order : [],
    choosing: null,
    question: null,
    moved: aswell
      ? { kind: 'asWell', station: stationNamed(to), also: stationNamed(now.stations[0] ?? '') }
      : { kind: 'moved', station: stationNamed(to) },
  });
