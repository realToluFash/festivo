import { describe, expect, it } from 'vitest';

import { guestCountsOf, rowGuests } from '../events/GuestCounts.ts';
import { pageShownOf } from '../overviewStages/overviewStagesPages.ts';
import {
  STAGE_STATES,
  type StageState,
  guestsLine,
  listWords,
  repliesShown,
} from '../overviewStages/overviewStagesRules.ts';
import { replyByAskCount } from '../events/ReplyBy.ts';
import { TOLD, notGuestsOf, owedOf, staged } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  type Visit,
  begun,
  begunAt,
  eventOf,
  guestsIn,
  listGuests,
  listedIn,
  relisted,
} from '../overviewStages/overviewStagesVisit.ts';
import { guestsAlone, peopleOf } from './eventGuests.ts';
import {
  type Choice,
  type Guest,
  countsOf,
  isHeldMatch,
  menuLines,
  stateOf,
  totalsOf,
} from './guestListRules.ts';
import { SORTED } from './guestListSample.ts';
import { listWords as guestWords } from './guestListWords.ts';
import { longListAt } from './longList.ts';

const { barSaid, notYetWords, totalsWords } = guestWords('en');

const WEDDING = eventOf('day');
const GALA = eventOf('dayLarge');

function guestsOf(visit: Visit, id: string): readonly Guest[] {
  const guests = guestsIn(visit, id);
  if (guests == null) throw new Error(`${id} has no list`);

  return guests;
}

function onEvents(visit: Visit, { told }: Seen) {
  return rowGuests(told.event, listGuests(listedIn(visit)), new Date(visit.now ?? 0));
}

function onOverview({ told }: Seen) {
  const { stage, figures, people } = staged(told);
  const figure = (key: string) => {
    const one = figures.find((shown) => shown.key === key);

    return one == null ? null : Number(one.value);
  };
  const card =
    stage === 'planning' && guestsLine(told.guests).replies
      ? Object.fromEntries(repliesShown(told.guests).map(({ key, count }) => [key, count]))
      : null;
  const door = people.strong == null ? null : Number.parseInt(people.strong, 10);

  return { coming: [figure('coming'), door], noReply: figure('noReply'), card };
}

function onTheList(visit: Visit, { told }: Seen) {
  const lines = menuLines(countsOf(guestsOf(visit, told.event.id)));

  return (choice: Choice) => lines.find((line) => line.choice === choice)?.count ?? null;
}

const given = <T>(figures: readonly (T | null | undefined)[]) =>
  figures.filter((figure) => figure != null);

const EVERY = STAGE_STATES.flatMap((state) => {
  const visit = begun(state);

  return listedIn(visit).map((seen) => ({ state, visit, seen, name: seen.told.event.name }));
});

describe('one event says one count, wherever it is drawn (sc-190518)', () => {
  it.each(EVERY)('$state: $name', ({ visit, seen }) => {
    const row = onEvents(visit, seen);
    const overview = onOverview(seen);
    const { event, listed } = pageShownOf(seen.told);
    const list = onTheList(visit, seen);
    const totals = totalsOf(guestsOf(visit, seen.told.event.id));
    const { guests } = seen.told;

    const drawn = {
      coming: [...overview.coming, overview.card?.['coming'], row?.coming, event.guests?.coming],
      noReply: [overview.noReply, overview.card?.['noReply'], event.guests?.notReplied],
      notComing: [overview.card?.['notComing'], event.guests?.cantMake],
      maybe: [overview.card?.['maybe']],
      held: [overview.card?.['held']],
    };
    for (const choice of ['coming', 'noReply', 'notComing', 'maybe', 'held'] as const)
      for (const figure of given(drawn[choice]))
        expect([choice, figure]).toEqual([choice, list(choice)]);
    if (event.guests != null) expect(given(drawn.coming).length).toBeGreaterThan(1);
    if (row != null) expect(row.notReplied).toBe((list('noReply') ?? 0) + guests.heldNoReply);

    expect(listed).toBe(totals.people);
    if (listed != null) expect(listWords(guests)).toBe(`${totals.people} on the list`);
    expect(list('notYetInvited')).toBe(totals.notYetInvited);
    expect(guests.invited + totals.notYetInvited + (guests.companions - guests.held)).toBe(
      totals.people,
    );
    expect(peopleOf(guestsOf(visit, seen.told.event.id))).toEqual(guests);
  });

  it('has every event drawn in more than one place to compare', () => {
    expect(new Set(EVERY.map(({ name }) => name)).size).toBe(7);
    expect(EVERY.filter(({ visit, seen }) => onEvents(visit, seen) != null).length).toBeGreaterThan(
      20,
    );
  });

  it('says 21 and 96 of the wedding on 24 October, with its 6 companions told apart', () => {
    const visit = begun('planning');
    const guests = guestsOf(visit, WEDDING);
    const totals = totalsOf(guests);

    expect([totalsWords(totals), notYetWords(totals)]).toEqual([
      '150 guests, 156 people',
      '14 not yet invited',
    ]);
    expect(barSaid(countsOf(guests))).toBe(
      'Replies from invited guests. Coming: 96. Not sure yet: 10. No reply: 21. Not coming: 9. Total invited: 136. Opens the filter.',
    );
    expect(guests.filter(isHeldMatch)).toHaveLength(6);
  });

  it('counts no companion held behind a guest who owes a reply as a reply on Events', () => {
    const visit = begun('planning');
    const { invited, coming, maybe, notComing, noReply, held, heldNoReply } =
      listedIn(visit)[0]?.told.guests ?? TOLD.setup.guests;

    expect(listGuests(listedIn(visit))[WEDDING]).toEqual({
      invited: 142,
      coming: 96,
      replied: 117,
    });
    expect(coming + maybe + notComing + (held - heldNoReply)).toBe(117);
    expect([noReply + heldNoReply, invited - 117]).toEqual([25, 25]);
  });

  it('says in Reply by and Dates who has not replied, companions included, as the list has them', () => {
    const asks = (state: StageState) => {
      const visit = begun(state);
      const waiting = guestsOf(visit, eventOf(state)).filter((one) => stateOf(one) === 'noReply');
      const owed = owedOf(TOLD[state].guests);

      expect(owed).toEqual({
        guests: waiting.length,
        companions: waiting.reduce((sum, one) => sum + one.companions.length, 0),
      });

      return replyByAskCount(owed);
    };

    expect(asks('planning')).toBe('25 haven’t replied (21 guests and 4 of their companions).');
    expect([asks('day'), asks('dayLarge')]).toEqual(['14 haven’t replied.', '41 haven’t replied.']);
  });

  it.each(['day', 'dayLarge', 'small'] as const)('%s: nobody brings a companion', (state) => {
    const guests = guestsOf(begun(state), eventOf(state));

    expect(guests.every((guest) => guest.companions.length === 0)).toBe(true);
    expect(totalsOf(guests).people).toBe(TOLD[state].guests.list);
  });
});

describe('the organisation’s totals are its events’', () => {
  const outstanding = (visit: Visit) =>
    guestCountsOf(
      listedIn(visit).map((one) => one.told.event),
      listGuests(listedIn(visit)),
      new Date(visit.now ?? 0),
    ).notReplied;

  it.each(STAGE_STATES)('%s', (state) => {
    const visit = begun(state);
    const each = listedIn(visit).filter((seen) => onEvents(visit, seen) != null);

    expect(outstanding(visit)).toBe(
      each.reduce((sum, { told: { guests } }) => sum + guests.noReply + guests.heldNoReply, 0),
    );
  });

  it('counts the long list as an event of its own beside the wedding and the gala', () => {
    const seen = longListAt('day', 'manager');
    const { id, name } = seen.told.event;
    const visit = relisted(begunAt(seen), id, SORTED);
    const [own] = listedIn(visit);
    if (own == null) throw new Error('the long list has no event');
    const list = onTheList(visit, own);

    expect(listedIn(visit).map((one) => one.told.event.name)).toEqual([
      name,
      'Adaeze & Tunde’s wedding',
      'Winter charity gala',
    ]);
    expect(onEvents(visit, own)).toEqual({ coming: 612, notReplied: 214 });
    expect([list('coming'), list('noReply')]).toEqual([612, 214]);
    expect(own.told.guests).toEqual(guestsAlone(SORTED));
    expect(outstanding(visit)).toBe(214 + 14 + 41);
  });
});

describe('an event’s list is its own', () => {
  it('has one row for each guest, and neither its hosts nor who works on it', () => {
    for (const { visit, seen } of EVERY) {
      const guests = guestsOf(visit, seen.told.event.id);
      const names = guests.map((guest) => guest.name);

      expect(new Set(names).size).toBe(names.length);
      expect(new Set(guests.map((guest) => guest.id)).size).toBe(guests.length);
      expect(names.filter((one) => notGuestsOf(seen.told).has(one))).toEqual([]);
    }
  });

  it('shares nobody between the wedding and the gala of one day', () => {
    const visit = begun('day');
    const wedding = new Set(guestsOf(visit, WEDDING).map((guest) => guest.name));

    expect(guestsOf(visit, GALA).filter((guest) => wedding.has(guest.name))).toEqual([]);
    expect(guestsOf(visit, GALA).every((guest) => !guest.group?.includes('side'))).toBe(true);
  });

  it('is the same people from the draft to the day', () => {
    const people = (state: StageState) =>
      guestsOf(begun(state), eventOf(state)).map((guest) => guest.name);
    const planned = people('planning');

    expect(people('setup')).toEqual(planned);
    expect(people('planningUnsent')).toEqual(planned);
    expect(planned.filter((name) => !people('day').includes(name))).toEqual([]);
  });

  it('is made the same every time', () => {
    const [once, again] = [begun('day'), begun('day')].map((visit) => guestsOf(visit, GALA));

    expect(once).toEqual(again);
  });
});

describe('a change to one list is every page’s', () => {
  it('moves Coming and No reply by one on Events, the Overview, People and the list', () => {
    const before = begun('planning');
    const guest = guestsOf(before, WEDDING).find(
      (one) => stateOf(one) === 'noReply' && one.companions.length === 0,
    );
    const after = relisted(
      before,
      WEDDING,
      guestsOf(before, WEDDING).map((one) =>
        one === guest ? { ...one, reply: 'coming' as const } : one,
      ),
    );
    const read = (visit: Visit) => {
      const [seen] = listedIn(visit);
      if (seen == null) throw new Error('the wedding has gone');
      const overview = onOverview(seen);
      const list = onTheList(visit, seen);
      const row = onEvents(visit, seen);
      const page = pageShownOf(seen.told).event.guests;

      return {
        coming: [row?.coming, overview.coming[0], page?.coming, list('coming')],
        noReply: [overview.noReply, page?.notReplied, list('noReply')],
        owedOnEvents: row?.notReplied,
      };
    };

    expect(read(before)).toEqual({
      coming: [96, 96, 96, 96],
      noReply: [21, 21, 21],
      owedOnEvents: 25,
    });
    expect(read(after)).toEqual({
      coming: [97, 97, 97, 97],
      noReply: [20, 20, 20],
      owedOnEvents: 24,
    });
  });

  it('leaves the other event of the day as it was', () => {
    const visit = begun('day');
    const gala = guestsOf(visit, GALA);
    const moved = relisted(visit, WEDDING, guestsOf(visit, WEDDING).slice(1));

    expect(guestsOf(moved, GALA)).toBe(gala);
    expect(guestsOf(moved, WEDDING)).toHaveLength(155);
    expect(relisted(moved, WEDDING, guestsOf(moved, WEDDING))).toBe(moved);
  });
});
