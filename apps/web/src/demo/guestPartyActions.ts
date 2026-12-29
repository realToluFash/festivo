import { OPEN, type Visit, stepBack } from './guest.ts';
import { type Party, comingWith, hasStep, placeOf } from './guestCompanions.ts';
import { partyPeople } from './guestKitchen.ts';
import { type GuestKitchenActions, freshKitchen } from './useGuestKitchen.ts';

type Go = (change: (was: Visit) => Partial<Visit>, want?: string) => void;

export interface PartyActions {
  change: (next: (party: Party) => Party, want?: string) => void;
  next: () => void;
  back: () => void;
  edit: () => void;
  /** sc-5223: every row on Not coming skips the kitchen step for Check and send. */
  nobody: () => void;
  /** After the 422: the invitation as it is now, from Who's coming? again. */
  reload: () => void;
}

export function partyActions(go: Go, kitchen: GuestKitchenActions, visit: Visit): PartyActions {
  const { view } = visit;
  const from =
    view.kind === 'withYou' ? view.from : view.kind === 'changing' ? 'changing' : 'answer';

  return {
    change: (next, want) => go((was) => ({ party: next(was.party) }), want),
    next: () => {
      go((was) => {
        const coming = comingWith(was.party).map((one) => ({
          key: one.key,
          name: one.name,
          place: one.name == null ? placeOf(was.party, one) : null,
        }));
        const kitchen = was.kitchen;

        return {
          companionsComing: coming.length,
          kitchen:
            kitchen == null
              ? freshKitchen(from, was, coming)
              : {
                  ...kitchen,
                  people: partyPeople(
                    kitchen.people,
                    coming,
                    kitchen.record,
                    !was.party.household || was.party.own,
                  ),
                  from,
                },
        };
      });
      kitchen.open(from);
    },
    back: () =>
      go(
        (was) => ({
          view: stepBack(was.view.kind === 'withYou' ? was.view.from : 'answer'),
        }),
        'row-coming',
      ),
    edit: () =>
      go(
        (was) => {
          const back =
            was.kitchen == null || was.kitchen.from === 'closed' ? 'answer' : was.kitchen.from;

          return was.party.household
            ? { view: stepBack(back) }
            : { view: { kind: 'withYou', from: back } };
        },
        visit.party.household ? 'whoHead' : 'withYouHead',
      ),
    nobody: () =>
      go(
        () => ({
          view: { kind: 'check', busy: false, failed: false, refused: false, from },
          kitchen: null,
          companionsComing: 0,
        }),
        'checkHead',
      ),
    reload: () => go(() => ({ view: OPEN, kitchen: null }), 'whoHead'),
  };
}

/** The kitchen step's own Back returns to Who's coming with you? when there is one, before the date only. */
export function withPartyBack(
  kitchen: GuestKitchenActions,
  visit: Visit,
  party: PartyActions,
): GuestKitchenActions {
  return hasStep(visit.party) &&
    !visit.party.household &&
    visit.view.kind === 'kitchen' &&
    visit.kitchen?.from !== 'closed'
    ? { ...kitchen, back: party.edit }
    : kitchen;
}
