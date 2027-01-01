import type { GroupChoice } from '@soirely/api-client';
import { needsInputOf, type NeedsTyped } from '@soirely/domain';

export interface Values {
  fullName: string;
  email: string;
  country: string;
  number: string;
  companions: readonly Companion[];
  language: string | null;
  greetAs: string;
  needs: NeedsTyped;
  household: boolean;
}

type Companion = {
  id: string | null;
  name: string;
  needs: NeedsTyped;
  erased?: boolean;
  arrived?: boolean;
};

const FIELDS = ['fullName', 'greetAs', 'email', 'mobile', 'language', 'household'] as const;

type Field = (typeof FIELDS)[number];

function placeFields(one: Companion | undefined) {
  return one == null ? null : [one.name.trim(), needsInputOf(one.needs)];
}

function companionById(values: Values) {
  return new Map(values.companions.map((one) => [one.id, one]));
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function needsFacts(needs: NeedsTyped) {
  const { note: _note, ...facts } = needsInputOf(needs);
  return {
    ...facts,
    allergies: facts.allergies.sort(),
    access: facts.access.sort(),
    diet: facts.diet.sort(),
  };
}

export function recoverGuestEdit(
  draft: Values,
  base: Values,
  latest: Values,
  comparable: (values: Values) => Record<Field, string>,
  draftGroup: GroupChoice | undefined,
  baseGroup: GroupChoice,
  latestGroup: GroupChoice,
  householdBeforeEmptying: boolean | null,
) {
  const patches: Partial<Values> = {};
  const theirPatches: Partial<Values> = {};
  const fields: Field[] = [];
  const restoredPlace = latest.companions.some((one) => one.erased === true);
  const replay =
    restoredPlace && householdBeforeEmptying != null
      ? { ...draft, household: householdBeforeEmptying, companions: latest.companions }
      : draft;
  const mine = comparable(replay);
  const before = comparable(base);
  const theirs = comparable(latest);

  for (const field of FIELDS) {
    if (mine[field] === before[field]) continue;
    if (field === 'mobile') {
      Object.assign(patches, { country: draft.country, number: draft.number });
    } else Object.assign(patches, { [field]: replay[field] });

    if (theirs[field] === before[field] || theirs[field] === mine[field]) continue;
    fields.push(field);
    if (field === 'mobile') {
      Object.assign(theirPatches, { country: latest.country, number: latest.number });
    } else Object.assign(theirPatches, { [field]: latest[field] });
  }

  function recoverNeeds(drafted: NeedsTyped, opened: NeedsTyped, current: NeedsTyped) {
    const draftedFacts = needsFacts(drafted);
    const openedFacts = needsFacts(opened);
    const currentFacts = needsFacts(current);
    const mineFacts = !same(draftedFacts, openedFacts);
    const theirFacts = !same(currentFacts, openedFacts);
    const mineNote = drafted.note.trim() !== opened.note.trim();
    const theirNote = current.note.trim() !== opened.note.trim();
    const factsConflict = mineFacts && theirFacts && !same(draftedFacts, currentFacts);
    const noteConflict = mineNote && theirNote && drafted.note.trim() !== current.note.trim();
    const kept = {
      ...(mineFacts ? drafted : current),
      note: mineNote ? drafted.note : current.note,
    };

    return {
      kept,
      chooseTheirs: (values: NeedsTyped): NeedsTyped => ({
        ...(factsConflict ? current : values),
        note: noteConflict ? current.note : values.note,
      }),
    };
  }

  const draftPlaces = companionById(draft);
  const basePlaces = companionById(base);
  const names: string[] = [];
  const needs = new Map<string, ReturnType<typeof recoverNeeds>>();
  const currentNeeds = recoverNeeds(draft.needs, base.needs, latest.needs);
  const useNames = new Map<string, string>();
  let dropped = false;
  const companions = latest.companions.flatMap((place) => {
    const drafted = draftPlaces.get(place.id);
    const opened = basePlaces.get(place.id);

    if (place.erased === true) {
      if (opened?.erased === true && drafted == null) return [];
      if (opened?.erased !== true && !same(placeFields(drafted), placeFields(opened))) {
        dropped = true;
      }
      return [place];
    }
    if (opened == null || place.id == null) return [place];
    if (drafted == null) return place.arrived !== true ? [] : [place];

    const renamed = drafted.name.trim() !== opened.name.trim();

    if (
      renamed &&
      place.name.trim() !== opened.name.trim() &&
      place.name.trim() !== drafted.name.trim()
    ) {
      names.push(place.id);
      useNames.set(place.id, place.name);
    }
    const recovered = recoverNeeds(drafted.needs, opened.needs, place.needs);
    needs.set(place.id, recovered);

    return [{ ...place, name: renamed ? drafted.name : place.name, needs: recovered.kept }];
  });
  companions.push(...draft.companions.filter((one) => one.id == null));

  const group =
    draftGroup !== undefined && !same(draftGroup, baseGroup) && !same(draftGroup, latestGroup)
      ? draftGroup
      : undefined;
  const groupConflict = group !== undefined && !same(baseGroup, latestGroup);

  return {
    values: { ...latest, ...patches, needs: currentNeeds.kept, companions },
    fields,
    names,
    dropped,
    group,
    groupConflict,
    chooseTheirs: (values: Values): Values => ({
      ...values,
      ...theirPatches,
      needs: currentNeeds.chooseTheirs(values.needs),
      companions: values.companions.map((one) => {
        if (one.id == null || one.erased === true) return one;
        return {
          ...one,
          name: useNames.get(one.id) ?? one.name,
          needs: needs.get(one.id)?.chooseTheirs(one.needs) ?? one.needs,
        };
      }),
    }),
  };
}
