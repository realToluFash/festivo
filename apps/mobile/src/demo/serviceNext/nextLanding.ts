import { type NextView, openWork, servedByAll } from '@soirely/domain';

import type { Speech } from '../writeToGuests/writeWords.ts';
import { gets } from './nextGets.ts';
import {
  type Now,
  askKey,
  floorNow,
  itemsAt,
  legOf,
  rowsIn,
  settledAt,
  stillWaiting,
  viewNow,
} from './nextNow.ts';
import { doneWords, hourOf, refusedWords } from './nextWords.ts';

/** A press of the waiter's, and what it was on. */
export type Pressed =
  | {
      on:
        | 'start'
        | 'check'
        | 'take'
        | 'setDown'
        | 'tick'
        | 'allServed'
        | 'sendBack'
        | 'pause'
        | 'carryOn'
        | 'choose'
        | 'goOn'
        | 'undo'
        | 'decline'
        | 'perTrip'
        | 'openStop';
    }
  | { on: 'mark' | 'bringAfter'; plate: string; item: string }
  | { on: 'takeOff' | 'openSendBack' | 'closeSendBack'; plate: string }
  | { on: 'takeRequest' | 'doneRequest' | 'startDecline' | 'keepRequest'; request: string }
  | { on: 'openAsk' | 'closeAsk' }
  | { on: 'answer'; guest: string };

/** What stands where the tray does: a change of this is a new thing to read from its top. */
export function placeOf(now: Now): string {
  const { tray, offer } = viewNow(now);
  if (tray != null) return tray.tray.id;
  if (stillWaiting(now).length > 0) return 'still';

  return offer == null ? 'none' : 'offer';
}

function trayPlace(now: Now): string {
  const place = placeOf(now);

  return place === 'still'
    ? 'still'
    : place === 'offer'
      ? 'start'
      : place === 'none'
        ? 'title'
        : 'tray';
}

const workIn = (view: NextView) =>
  openWork(view.requests, view.asks).map((one) =>
    one.kind === 'request'
      ? { id: one.request.id, lands: `lines.${one.request.id}` }
      : { id: askKey(one.ask), lands: `ask.${askKey(one.ask)}` },
  );

/** The next open piece of work once one is done with, or the one before it at the list's end. */
function workAfter(was: Now, now: Now, id: string): string {
  const left = workIn(viewNow(now));
  const before = workIn(viewNow(was)).map((one) => one.id);
  const at = before.indexOf(id);
  const after = before.slice(at + 1).concat(before.slice(0, Math.max(0, at)).reverse());
  const next = after.find((one) => left.some((open) => open.id === one));

  return left.find((one) => one.id === next)?.lands ?? trayPlace(now);
}

/** A question's card, or the tray or the page once the question has cleared and its card with it. */
function afterAsk(now: Now, key: string): string {
  const { asks, tray } = viewNow(now);
  if (asks.some((one) => askKey(one) === key)) return `ask.${key}`;

  return tray == null ? 'title' : 'tray';
}

function afterTray(was: Now, now: Now, pressed: Pressed): string | null {
  const before = viewNow(was).tray;
  const { tray } = viewNow(now);
  if (tray == null || tray.tray.id !== before?.tray.id) return trayPlace(now);
  const leg = legOf(now, tray);
  const folded = tray.stops.find(
    (stop) =>
      settledAt(stop) === true &&
      before.stops.some((one) => one.id === stop.id && settledAt(one) === false),
  );
  if (folded != null) return `stop.${folded.id}`;
  switch (pressed.on) {
    case 'bringAfter':
      return `${pressed.plate}.${pressed.item}`;
    case 'takeOff':
      return 'check';
    case 'check': {
      if (!now.failed) return 'checked';
      const [first] = tray.stops
        .flatMap((stop) => rowsIn(now, stop))
        .flatMap(({ plate, items }) =>
          items
            .filter((item) => !item.toFollow && item.mark !== 'on' && item.mark !== 'bringAfter')
            .map((item) => `${plate.plate.id}.${item.key}`),
        );

      return first ?? 'check';
    }
    case 'take':
      return 'leg';
    case 'setDown':
      return 'at';
    case 'allServed':
    case 'sendBack': {
      const left = tray.plates.find((one) => one.plate.stage !== 'served');

      return left == null ? 'at' : `plate.${left.plate.id}`;
    }
    case 'pause':
      return leg === 'down' ? 'foot' : 'leg';
    case 'carryOn':
      if (leg === 'filling') return 'pause';
      if (leg === 'checked') return 'take';
      if (leg === 'onItsWay') return 'leg';

      return servedByAll(tray.plates).length > 0 ? 'foot' : 'at';
    default:
      return null;
  }
}

function afterUndo(was: Now, now: Now): string {
  const done = was.undo?.done;
  const { tray } = viewNow(now);
  if (done == null || (tray == null && done.kind !== 'start')) return trayPlace(now);
  switch (done.kind) {
    case 'start':
      return 'start';
    case 'mark':
    case 'bringAfter':
      return `${done.plate}.${done.item}`;
    case 'tick':
      return `plate.${done.plate}`;
    case 'sendBack':
      return `sendBack.${done.plate}`;
    case 'allServed':
      return 'foot';
    case 'check':
      return 'check';
    case 'takeToTable':
      return 'take';
    case 'pauseTray':
      return 'pause';
    case 'carryOn':
      return tray != null && legOf(now, tray) === 'down' ? 'foot' : 'leg';
    case 'takeOff':
    case 'choice':
      return trayPlace(now);
  }
}

/** Where a screen reader goes once a press has taken its own control away, or null where the control still stands. */
export function landsOn(was: Now, now: Now, pressed: Pressed): string | null {
  if (was === now) return null;
  const refusedNow = now.refused != null && now.refused !== was.refused;
  switch (pressed.on) {
    case 'start':
      return refusedNow ? null : 'tray';
    case 'goOn':
      return trayPlace(now);
    case 'undo':
      return afterUndo(was, now);
    case 'perTrip':
    case 'openStop':
      return null;
    case 'choose':
      return stillWaiting(was).length > 0 && stillWaiting(now).length === 0 ? trayPlace(now) : null;
    case 'openSendBack':
      return `sending.${pressed.plate}`;
    case 'closeSendBack':
      return `sendBack.${pressed.plate}`;
    case 'takeRequest':
      if (refusedNow) return null;

      return now.beaten.includes(pressed.request)
        ? `lines.${pressed.request}`
        : `request.${pressed.request}`;
    case 'doneRequest':
      return refusedNow ? null : workAfter(was, now, pressed.request);
    case 'decline':
      return was.declining == null || now.declining != null
        ? null
        : workAfter(was, now, was.declining.request);
    case 'keepRequest':
      return `decline.${pressed.request}`;
    case 'startDecline':
      return null;
    case 'openAsk':
      return 'ask';
    case 'closeAsk':
      return was.ask == null ? null : afterAsk(now, was.ask.key);
    case 'answer': {
      if (refusedNow || was.ask == null) return null;
      if (now.told != null && was.told !== now.told) return 'told';
      if (now.ask == null) return workAfter(was, now, was.ask.key);
      if (now.ask.late[pressed.guest] != null) return `late.${pressed.guest}`;
      const { guests } = now.ask;
      const open = (
        viewNow(now).asks.find((one) => askKey(one) === now.ask?.key)?.guests ?? []
      ).map((one) => one.guest.id);
      const after = guests.slice(guests.indexOf(pressed.guest) + 1).concat(guests);

      return `guest.${after.find((guest) => open.includes(guest)) ?? guests[0] ?? ''}`;
    }
    default:
      return afterTray(was, now, pressed);
  }
}

/** The words a screen reader is sent to are heard there, and not said before as well. */
export const saysItself = (lands: string) => lands === 'told' || lands.startsWith('late.');

/** What is read out of a press: a refusal first, then what was done and until when it can be taken back. */
export function wordsAfter(speech: Speech, was: Now, now: Now, pressed: Pressed): string | null {
  const { t } = speech;
  if (now.refused != null && now.refused !== was.refused)
    return refusedWords(speech, floorNow(now), now.refused);
  if (pressed.on === 'undo') return t('service.floor.undone');
  if (pressed.on === 'perTrip')
    return was === now ? null : t('service.next.perTripNow', { count: viewNow(now).platesPerTrip });
  if (pressed.on === 'decline' && now.declining?.wrong === true)
    return t('service.floor.requests.sayWhy');
  if (pressed.on === 'answer') {
    const late = now.told !== was.told ? now.told : now.ask?.late[pressed.guest];

    return late == null ? null : gets(speech, late);
  }
  if (pressed.on === 'takeRequest' && now.beaten.length > was.beaten.length) {
    const first = (floorNow(now).requests ?? []).find((one) => one.id === pressed.request);

    return first?.takenBy == null
      ? null
      : t('service.floor.requests.notTaken', {
          name: first.takenBy.name,
          time: hourOf(first.takenAt ?? first.openedAt),
        });
  }
  const { tray } = viewNow(now);
  if (pressed.on === 'check' && now.failed && tray != null)
    return t('service.next.leftLine', {
      count: tray.stops
        .flatMap(itemsAt)
        .filter((item) => item.mark !== 'on' && item.mark !== 'bringAfter').length,
    });
  if (now.undo == null || now.undo === was.undo) return null;
  const line = doneWords(speech, floorNow(now), now.undo.done);
  const until = t('service.floor.undoUntil', { time: hourOf(now.undo.until) });

  return now.kept.includes(now.undo.step)
    ? t('service.floor.undoSaidKept', { line, until, waiting: t('service.waitingToSend') })
    : t('service.floor.undoSaid', { line, until });
}
