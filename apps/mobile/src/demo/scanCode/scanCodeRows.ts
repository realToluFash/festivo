import type { CheckIn } from '@soirely/api-client';

import { clockOf } from '../../kit/checkIn.ts';
import { rescanned } from '../../kit/doorScan.ts';
import { type Person, peopleOf, saidOf } from '../../kit/scanPeople.ts';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { type Door, shownList } from './scanCodeFlow.ts';
import { scanWords } from './scanCodeWords.ts';

export interface PartyRow extends Omit<Person, 'mark'> {
  /** Coming takes no mark: the green door is for who has arrived. */
  mark: Person['mark'] | null;
  /** When this result recorded them, where Check in stood. */
  arrivedAt: string | null;
  checksIn: boolean;
}

export interface Party {
  rows: readonly PartyRow[];
  nothingNew: boolean;
  refused: boolean;
}

/** The list with what the open result recorded left out: its rows keep the reply they were found with. */
function asFound(list: CheckIn, recorded: readonly string[]): CheckIn {
  const found = <T extends { id: string }>(person: T): T =>
    recorded.includes(person.id) ? { ...person, arrival: null } : person;

  return {
    ...list,
    guests: list.guests.map((guest) => ({
      ...found(guest),
      companions: guest.companions.map(found),
    })),
  };
}

/** The open result's people, or null while none is open or the code is on nobody's list. */
export function partyOf(door: Door, speech: Speech): Party | null {
  const list = shownList(door);
  const { open } = door;
  if (list == null || open?.kind !== 'guest') return null;
  const now = rescanned(list, open.guestId);
  const found = asFound(list, door.recorded);
  const before = rescanned(found, open.guestId);
  if (now.kind !== 'guest' || before.kind !== 'guest') return null;
  const words = scanWords(speech);
  const arrivals = new Map([now.guest, ...now.companions].map((one) => [one.id, one.arrival]));

  return {
    rows: peopleOf(speech.i18n.t, before, found, open.twice, speech.locale).map((person) => {
      const mine = door.recorded.includes(person.id) ? (arrivals.get(person.id) ?? null) : null;
      const waits = mine != null && door.waiting.some((one) => one.guestId === person.id);

      return {
        ...person,
        arrived: person.arrived || mine != null,
        mark: mine != null ? 'arrived' : person.mark === 'coming' ? null : person.mark,
        line: waits ? `${person.line} · ${words.waits}` : person.line,
        arrivedAt: mine == null ? null : clockOf(mine.at),
        checksIn: !person.arrived && !person.erased && mine == null && open.closedFor !== person.id,
      };
    }),
    nothingNew: open.twice,
    refused: open.closedFor != null,
  };
}

export function saidOfOpen(door: Door, speech: Speech): string | null {
  if (door.open == null) return null;
  const party = partyOf(door, speech);
  if (party == null) return speech.t('checkIn.scan.notOnList');
  const words = scanWords(speech);
  const said = saidOf(
    party.rows.map((row) => ({ ...row, mark: row.mark ?? 'coming' })),
    party.nothingNew,
    words.nothingNew,
  );

  return party.refused ? `${said}. ${words.refused}. ${words.closedThen}` : said;
}
