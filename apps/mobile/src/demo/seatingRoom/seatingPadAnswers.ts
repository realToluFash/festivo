import type { SeatingPlan } from '@soirely/api-client';
import { guestOf, overlappingIds } from '@soirely/domain';

import { type Pad, type PadSave, near, padOf } from './seatingPad.ts';
import { EVERYWHERE, placesShown, sectionChoices } from './seatingRoomFilter.ts';
import { type Floor, type Sent, answered } from './seatingRoomFlow.ts';
import { type Change, type Names, arrangedPlan } from './seatingRoomLayout.ts';
import {
  type Answer,
  type Refusal,
  placeAt,
  received,
  seatGuest,
  usableChairs,
} from './seatingRoomRules.ts';
import { rowOf } from './seatingRoomRows.ts';
import { WHOLE } from './seatingRoomSight.ts';

/** A table that is short is asked about where it was pressed, chair or no chair: the phone says it in the table's own row. */
function shortHere(floor: Floor, sent: Sent | null, was: Floor): Floor {
  if (sent?.save.kind !== 'seat' || floor.short != null || was.server == null) return floor;
  const { placement } = sent.save;
  if (placement.chair != null || floor.said != null || floor.failed != null) return floor;
  const answer = seatGuest(was.server.plan, placement);

  return answer.kind === 'short'
    ? { ...floor, short: { placement, free: answer.free, party: answer.party } }
    : floor;
}

function floorAnswered(pad: Pad, names: Names): Pad {
  const was = pad.floor;
  const { sending } = was;
  if (sending == null) return pad;
  const floor = shortHere(answered(was, names.table), sending, was);
  const next: Pad = {
    ...pad,
    floor: { ...floor, sheet: floor.sheet?.kind === 'seats' ? null : floor.sheet },
  };
  if (sending.save.kind === 'start' && floor.plan != null)
    return { ...next, view: 'room', mode: 'arrange', sight: WHOLE };
  if (sending.save.kind === 'undo' && was.said?.kind === 'swapped') {
    const refused = floor.said?.kind === 'undoRefused';
    const at = refused
      ? floor.marks.map(({ id }) => id)
      : was.said.moves.flatMap(({ to }) => (to == null ? [] : [to.id]));

    return at.length < (refused ? 1 : 2)
      ? next
      : { ...next, view: 'room', sight: near(...new Set(at)) };
  }

  return next;
}

function turnsSpace(save: Change): boolean {
  return save.kind === 'table' && save.changes.wheelchairSpaces != null;
}

/** Where no space was free it stands over something, so it is not said to have found one. */
function standsFree(plan: SeatingPlan, id: string | null): id is string {
  return id != null && !overlappingIds(plan).has(id);
}

function landed(
  pad: Pad,
  save: Change,
  answer: Extract<Answer, { kind: 'done' }>,
  was: Floor,
): Pad {
  const { floor } = pad;

  switch (save.kind) {
    case 'add':
      return {
        ...pad,
        placing: null,
        chosen: pad.view === 'room' ? answer.tableId : null,
        shows: placesShown(floor.plan!, pad.shows).some((row) => row.id === answer.tableId)
          ? pad.shows
          : EVERYWHERE,
        floor: {
          ...floor,
          said:
            save.at == null && standsFree(floor.plan!, answer.tableId)
              ? { kind: 'added', tableId: answer.tableId }
              : null,
        },
      };
    case 'table':
    case 'row':
    case 'seat':
      if (turnsSpace(save)) return pad;

      return pad.open?.kind === 'item'
        ? { ...pad, open: { kind: 'item', page: 'actions', problem: null } }
        : { ...pad, open: null };
    case 'move':
      return { ...pad, chosen: save.id, open: null };
    case 'duplicate':
      return {
        ...pad,
        open: null,
        chosen: pad.view === 'room' ? answer.tableId : null,
        floor: {
          ...floor,
          said: standsFree(floor.plan!, answer.tableId)
            ? { kind: 'added', tableId: answer.tableId }
            : null,
        },
      };
    case 'clear':
      return {
        ...pad,
        open: null,
        chosen: null,
        floor: { ...floor, marks: [], said: { kind: 'cleared', moves: answer.moves } },
      };
    case 'delete': {
      const gone = was.plan == null ? null : rowOf(was.plan, save.id);

      return {
        ...pad,
        ask: null,
        chosen: null,
        openRows: pad.openRows.filter((id) => id !== save.id),
        floor: {
          ...floor,
          marks: [],
          said: gone == null ? null : { kind: 'deleted', place: gone, guests: gone.taken },
        },
      };
    }
    case 'room':
      return { ...pad, sight: WHOLE, snap: pad.settings?.snap ?? pad.snap, settings: null };
    case 'addSection':
    case 'section':
    case 'deleteSection':
      return {
        ...pad,
        ask: null,
        settings: pad.settings == null ? null : { ...pad.settings, section: null },
      };
  }
}

function intendedSeatGone({ plan, failed, short, chair }: Floor): boolean {
  const placement = failed?.save.kind === 'seat' ? failed.save.placement : short?.placement;
  const intended = placement ?? (chair == null ? null : { placeId: chair.id, chair: chair.seat });
  if (plan == null || intended == null) return false;
  const place = placeAt(plan, intended.placeId);

  return place == null || (intended.chair != null && !usableChairs(place).includes(intended.chair));
}

/** The guest stays picked: only the seat they were meant for has gone. */
function withoutGoneSeat(pad: Pad): Pad {
  const { picked, said } = pad.floor;
  if (!intendedSeatGone(pad.floor)) return pad;
  if (picked == null && said?.kind === 'deleted')
    return { ...pad, chairFirst: false, floor: { ...pad.floor, chair: null } };

  return {
    ...pad,
    chairFirst: false,
    floor: {
      ...pad.floor,
      chair: null,
      short: null,
      failed: null,
      marks: [],
      said: { kind: 'seatGone' },
    },
  };
}

/** **Filter** marks the section that is chosen, so it cannot stay on one it no longer offers. */
function stillOffered(pad: Pad): Pad {
  const { shows, floor } = pad;
  if (shows.section == null || floor.plan == null) return pad;
  const offered = sectionChoices(floor.plan).some(({ id }) => id === shows.section);

  return offered ? pad : { ...pad, shows: { ...shows, section: null } };
}

function refused(pad: Pad, save: Change, answer: Refusal): Pad {
  const { floor, open, settings } = pad;
  if (save.kind === 'room' && settings != null && answer.kind === 'outside') {
    const { widthCm, lengthCm } = save.room;

    return {
      ...pad,
      settings: { ...settings, refused: { count: answer.ids.length, widthCm, lengthCm } },
    };
  }
  if ((save.kind === 'section' || save.kind === 'addSection') && settings?.section != null)
    return {
      ...pad,
      settings: { ...settings, section: { ...settings.section, problem: answer } },
    };
  if (
    (save.kind === 'table' || save.kind === 'row' || save.kind === 'seat') &&
    open?.kind === 'item'
  )
    return { ...pad, open: { ...open, problem: answer } };
  const held = answer.kind === 'inUse' && guestOf(floor.plan!, answer.guestId)?.fullName == null;
  if (answer.kind === 'inUse' && !(turnsSpace(save) && held))
    return { ...pad, open: null, floor: { ...floor, said: answer } };
  if (answer.kind === 'outside' && 'id' in save)
    return {
      ...pad,
      open: null,
      floor: { ...floor, said: { kind: 'outside', placeId: save.id } },
    };

  return { ...pad, open: null, ask: null, floor: { ...floor, said: { kind: 'notSaved' } } };
}

function layoutAnswered(
  pad: Pad,
  { key, save }: { key: string; save: PadSave },
  names: Names,
): Pad {
  const { floor, settings } = pad;
  const { server, mishap } = floor;
  const back = { ...pad, saving: null, floor: { ...floor, mishap: null } };
  const unsaved = (now: Pad): Pad => {
    if (settings != null && now.ask == null)
      return { ...now, settings: { ...settings, failed: { key, save } } };
    if (now.open?.kind === 'item' && now.open.page !== 'actions')
      return { ...now, open: { ...now.open, problem: { kind: 'notSaved' } } };

    return { ...now, ask: null, open: null, floor: { ...now.floor, said: { kind: 'notSaved' } } };
  };
  if (server == null || mishap === 'fails' || !floor.online) return unsaved(back);
  if (save.kind === 'deletePlan')
    return padOf({ ...back.floor, plan: null, server: null, tray: false, said: null, marks: [] });
  const { desk, answer } = received(server, key, (plan, id) => arrangedPlan(plan, save, id, names));
  if (mishap === 'lost') return unsaved({ ...back, floor: { ...back.floor, server: desk } });
  const next = { ...back, floor: { ...back.floor, server: desk, plan: desk.plan } };

  return answer.kind === 'done'
    ? withoutGoneSeat(landed(next, save, answer, floor))
    : refused(next, save, answer);
}

export function padAnswered(pad: Pad, names: Names): Pad {
  const next =
    pad.saving == null ? floorAnswered(pad, names) : layoutAnswered(pad, pad.saving, names);

  return { ...stillOffered(next), dropped: false };
}
