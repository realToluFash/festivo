import { type DoorPerson, type DoorState, doorPeople } from './GuestsModel.ts';
import { COLLEAGUE } from './GuestsSample.ts';
import { W } from './GuestsWords.ts';

/** sc-213108: the door's list with some of its guests erased, or all of them. */
export type ErasedList = 'mixed' | 'all';

/** Inês is erased and Rui is not; Folasade's companion is erased and she is not. */
const MIXED: readonly string[] = ['musa', 'musa.0', 'ines', 'folasade.0', 'erased-walkin'];

const WALKED_IN: DoorPerson = {
  key: 'erased-walkin',
  name: W.erased,
  kind: 'walkin',
  companion: false,
  arrivedAt: '18:20',
  by: COLLEAGUE,
  failed: false,
};

export function erasedAtDoor(state: DoorState | null): ErasedList | null {
  if (state === 'mixedErased') return 'mixed';
  return state === 'allErased' ? 'all' : null;
}

/** Reply, seat and arrival stay; the name goes, and who recorded it once everybody is erased (sc-210692). An erased party is listed under E for Erased guest, as its old place would hint at the name. */
export function erasedPeople(list: ErasedList): DoorPerson[] {
  const everybody = [...doorPeople(), WALKED_IN].map((p) =>
    p.key === 'kwame' ? { ...p, arrivedAt: '18:25', by: COLLEAGUE } : p,
  );
  const people = everybody.map((p) => {
    if (list === 'all') return { ...p, name: W.erased, by: null, erased: true };
    return MIXED.includes(p.key) ? { ...p, name: W.erased, erased: true } : p;
  });
  const partyOf = (p: DoorPerson) => p.key.split('.')[0];

  return people
    .filter((p) => !p.companion)
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((host) => [host, ...people.filter((p) => p.companion && partyOf(p) === host.key)]);
}
