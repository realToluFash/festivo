import type { SeatingChair, SeatingMove, SeatingPlan } from '@soirely/api-client';
import { guestOf, seatingName } from '@soirely/domain';

import { placeName } from '../../kit/seatingWords.ts';
import { type Floor, type Said, pickedIn } from './seatingRoomFlow.ts';
import { lastFreeChair, partyOf } from './seatingRoomRules.ts';
import {
  type Say,
  type Speech,
  chairList,
  chairPlace,
  placeCalled,
  promptFor,
  retryLabel,
  story,
} from './seatingRoomWords.ts';
import { rowOf } from './seatingRoomRows.ts';

export type BarPress = 'cancel' | 'undo' | 'review' | 'retry' | 'needs';

export interface Bar {
  /** A prompt or a failed save keeps a space of its own over the tabs; a result floats, and goes by itself. */
  stays: boolean;
  words: string;
  detail: string | null;
  presses: readonly BarPress[];
}

function nameOf({ t }: Speech, plan: SeatingPlan, guestId: string): string {
  const guest = guestOf(plan, guestId);

  return guest == null ? '' : seatingName(t, guest);
}

function seatedWords(
  speech: Speech,
  plan: SeatingPlan,
  moves: readonly SeatingMove[],
  apart: boolean,
): string {
  const { t, language } = speech;
  const [lead] = moves;
  const chairs = moves.flatMap(({ to }) => (to == null ? [] : [to]));
  if (lead == null || chairs[0] == null) return '';
  const name = nameOf(speech, plan, lead.guestId);
  if (moves.length === 1)
    return t('seating.seatedOne', { name, table: chairPlace(t, plan, chairs[0]) });

  return story(t, apart ? 'seatedApart' : 'seatedTogether', {
    name,
    count: moves.length - 1,
    table: placeCalled(speech.t, plan, chairs[0].id),
    seats: chairList(
      language,
      chairs.map(({ seat }) => seat),
    ),
  });
}

function swappedWords(
  speech: Speech,
  plan: SeatingPlan,
  { first, second, moves }: Extract<Said, { kind: 'swapped' }>,
): string {
  const seated = moves.filter(({ to }) => to != null);
  if (seated.length < 2) return seatedWords(speech, plan, seated, false);

  return story(speech.t, 'swapped', {
    first: nameOf(speech, plan, first),
    second: nameOf(speech, plan, second),
  });
}

export function saidWords(speech: Speech, plan: SeatingPlan, said: Said): string {
  const { t } = speech;
  const at = (chair: SeatingChair | null | undefined) =>
    chair == null ? '' : chairPlace(t, plan, chair);

  switch (said.kind) {
    case 'seated':
      return seatedWords(speech, plan, said.moves, said.apart);
    case 'swapped':
      return swappedWords(speech, plan, said);
    case 'unseated':
      return t('seating.unseatedOne', { name: nameOf(speech, plan, said.guestId) });
    case 'added':
      return story(t, 'tableAdded', { name: placeCalled(speech.t, plan, said.tableId) });
    case 'startedFirst':
      return story(t, 'startedFirst');
    case 'race': {
      const guest = guestOf(plan, said.guestId);
      const name = nameOf(speech, plan, said.guestId);

      return guest?.seat == null
        ? t('seating.race', { name })
        : t('seating.raceSeated', { name, place: at(guest.seat) });
    }
    case 'full':
      return t('seating.tableFull', { table: placeCalled(speech.t, plan, said.placeId) });
    case 'inUse':
      return t('seating.spaceTaken', { name: nameOf(speech, plan, said.guestId) });
    case 'seatedElsewhere':
      return story(t, 'foundAt', {
        name: nameOf(speech, plan, said.guestId),
        place: at(guestOf(plan, said.guestId)?.seat),
      });
    case 'notWaiting':
      return story(t, 'notWaiting', { name: nameOf(speech, plan, said.guestId) });
    case 'seatGone':
      return story(t, 'seatGone');
    case 'guestGone':
      return story(t, 'guestGone', { name: seatingName(t, said.guest) });
    case 'undone':
      return t('seating.undone');
    case 'undoRefused':
      return t('seating.undoRefused');
    case 'notSaved':
      return t('seating.notSaved');
    case 'cleared':
      return story(t, 'backInTray', { count: said.moves.length });
    case 'deleted':
      return said.guests === 0
        ? story(t, 'deletedAlone', { table: placeName(t, said.place) })
        : story(t, 'tableDeleted', { table: placeName(t, said.place), count: said.guests });
    case 'outside':
      return t('seating.outside', { name: placeCalled(speech.t, plan, said.placeId) });
  }
}

function chairPrompt({ t }: Speech, plan: SeatingPlan, chair: SeatingChair): string {
  const words = story(t, 'chooseGuest', { place: chairPlace(t, plan, chair) });

  return lastFreeChair(plan, chair) ? `${words} ${story(t, 'lastSeat')}` : words;
}

function pressFor(said: Said): BarPress[] {
  if (said.kind === 'undoRefused') return ['review'];

  return 'moves' in said ? ['undo'] : [];
}

/** `needsAway` while what the picked party needs has gone out of sight, on a phone alone. */
export function barOf(speech: Speech, floor: Floor, needsAway = false): Bar | null {
  const { t } = speech;
  const { plan, failed, said, chair, picked } = floor;
  if (plan == null) return null;
  const callsBack: BarPress[] = needsAway && picked != null ? ['needs', 'cancel'] : ['cancel'];
  if (failed?.save.kind === 'seat') {
    const { placement } = failed.save;
    const { guestId, placeId, chair: seat, alone } = placement;
    const party = partyOf(plan, placement);
    const row = rowOf(plan, placeId);
    const place =
      row == null || seat == null
        ? placeCalled(speech.t, plan, placeId)
        : chairPlace(t, plan, { kind: row.item.kind, id: placeId, seat });
    const others = alone ? 0 : (party?.companions.length ?? 0);

    return {
      stays: true,
      words: t('seating.notSaved'),
      detail: retryLabel(t, nameOf(speech, plan, guestId), others, place),
      presses: ['retry', 'cancel'],
    };
  }
  if (said != null) {
    const holds = picked != null || chair != null;

    return {
      stays: holds,
      words: saidWords(speech, plan, said),
      detail: null,
      presses: holds ? callsBack : pressFor(said),
    };
  }
  if (chair != null)
    return {
      stays: true,
      words: chairPrompt(speech, plan, chair),
      detail: null,
      presses: ['cancel'],
    };
  const party = pickedIn(floor);

  return party == null
    ? null
    : { stays: true, words: promptFor(t, party), detail: null, presses: callsBack };
}

export function pressWords(t: Say, press: BarPress): string {
  if (press === 'review') return story(t, 'reviewSeats');
  if (press === 'needs') return story(t, 'showNeeds');

  return t({ cancel: 'seating.cancel', undo: 'seating.undo', retry: 'seating.tryAgain' }[press]);
}

/** Cancel and a look at the needs wait for a save on its way, and what is sent for a connection too. A look at the seats waits for neither. */
export function pressWaits(press: string, { busy, saving }: { busy: boolean; saving: boolean }) {
  if (press === 'review') return false;

  return press === 'cancel' || press === 'needs' ? saving : busy;
}
