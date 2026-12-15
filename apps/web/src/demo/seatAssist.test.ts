import { describe, expect, it } from 'vitest';

import { PROPOSED_AT, tidied, withoutProposal } from './autoSeat.ts';
import { CHIEF_HOUSEHOLD, PRIYA, type Party, restOf } from './seating.ts';
import {
  acceptSeats,
  assistPending,
  chipsOf,
  discardSeats,
  endedByAuto,
  groupChip,
  liveRow,
  lookedAtSeats,
  namesOf,
  offerOf,
  planLine,
  proposedOn,
  tableProposedWords,
} from './seatAssist.ts';
import { changedEight, seatSeedOf } from './seatAssistSeed.ts';
import { type Ui, freshUi, proposedUi } from './seatingSeed.ts';

const party = (id: string, group: string | null, companions: string[] = []): Party => ({
  id,
  name: `${id} Person`,
  companions,
  group,
  reply: 'coming',
});

const proposed = () => proposedOn({ ...freshUi(), tab: 'seat' }, 'everyone');

const emptiedEight = (ui: Ui): Ui => ({ ...ui, plan: withoutProposal(ui.plan, 't8') });

function oneLeftFour(ui: Ui): Ui {
  let cut = false;

  return {
    ...ui,
    plan: {
      ...ui.plan,
      items: ui.plan.items.map((item) =>
        item.id !== 't4'
          ? item
          : {
              ...item,
              chairs: item.chairs.map((chair) => {
                if (cut || chair.state !== 'empty' || chair.proposed == null) return chair;
                cut = true;
                const { proposed: _who, proposedParty: _party, ...rest } = chair;

                return rest;
              }),
            },
      ),
    },
  };
}

describe('what the panel offers', () => {
  it('offers chips only to seating.manage, with drafting on, somebody to seat and no Auto-seat proposal', () => {
    const base = { manage: true, draftingOn: true, without: 12, autoProposal: false };

    expect(offerOf(base)).toBe('chips');
    expect(offerOf({ ...base, manage: false })).toBe('explainsOnly');
    expect(offerOf({ ...base, draftingOn: false })).toBe('questionsOnly');
    expect(offerOf({ ...base, without: 0 })).toBe('nobody');
    expect(offerOf({ ...base, autoProposal: true })).toBe('autoHas');
  });

  it('names the group with most coming without a seat, a tie by name in the locale', () => {
    expect(groupChip(freshUi().tray, 'en-GB')).toBe('Friends');
    expect(groupChip([party('a', 'Zeta', ['x']), party('b', 'Émile', ['y'])], 'fr')).toBe('Émile');
  });

  it('hides Seat the {group} when no group has anyone without a seat', () => {
    const tray = [party('a', null)];

    expect(groupChip(tray, 'en-GB')).toBeNull();
    expect(chipsOf(tray, 'en-GB')).toEqual(['everyone', 'fill']);
  });
});

describe('the proposal', () => {
  it('marks dashed seats and stamps each table, seating nobody', () => {
    const ui = proposed();
    const t8 = ui.plan.items.find((item) => item.id === 't8');

    expect(t8?.chairs.filter((chair) => chair.proposed != null)).toHaveLength(3);
    expect(t8?.chairs.filter((chair) => chair.state === 'taken')).toHaveLength(5);
    expect(Object.keys(ui.auto.stamps).sort()).toEqual(['t10', 't4', 't8']);
    expect(ui.auto.by).toBeNull();
    expect(ui.tray).toHaveLength(freshUi().tray.length);
    expect(assistPending(ui)).toBe(true);
  });

  it('says what it planned, of everyone sent', () => {
    const ui = proposed();

    expect(ui.assist == null ? '' : planLine(ui.assist)).toBe(
      'A plan for 9 of 12 guests without a seat.',
    );
    expect(lookedAtSeats(ui.plan, ui.tray, null)).toEqual([
      'the seating plan: 13 tables',
      '12 guests without a seat',
    ]);
  });

  it('over 500 without a seat, says 500 were sent', () => {
    const ui = proposedOn(freshUi(), 'everyone', { sent: 500, total: 640 });

    expect(lookedAtSeats(ui.plan, ui.tray, ui.assist?.over ?? null)[1]).toBe(
      '500 of 640 guests without a seat',
    );
    expect(ui.assist == null ? '' : planLine(ui.assist)).toBe(
      'A plan for 9 of 500 guests without a seat.',
    );
  });

  it('names people by first name, counting a companion with no name', () => {
    expect(namesOf([party('Amaka', null, ['Guest of Amaka', 'Guest of Amaka'])])).toBe('Amaka + 2');
    expect(namesOf([party('Sophie', null, ['Marc Laurent'])])).toBe('Sophie and Marc');
  });

  it('counts each party’s unnamed companions after the guest they came with, not after the last name', () => {
    const amaka = party('Amaka', null, ['Guest of Amaka', 'Guest of Amaka']);

    expect(namesOf([amaka, party('Imran', null)])).toBe('Amaka + 2 and Imran');
    expect(namesOf([party('Imran', null), amaka])).toBe('Imran and Amaka + 2');
    expect(namesOf([amaka, party('Chidi', null, ['Ngozi Okeke', 'Guest of Chidi'])])).toBe(
      'Amaka + 2, Chidi + 1 and Ngozi',
    );
  });
  it('with the guest they came with seated elsewhere, counts their companions as that guest’s, by full name', () => {
    const amakaAlone = (ui: Ui): Ui => ({
      ...ui,
      tray: ui.tray.map((one) => (one.id === 'amaka' ? restOf(one) : one)),
    });
    const tableEight = (asked: 'fill' | 'everyone') => {
      const ui = proposedOn(amakaAlone({ ...freshUi(), tab: 'seat' }), asked);
      const ids = ui.assist?.rows.find((row) => row.table === 't8')?.parties ?? [];

      return namesOf(
        ids.map((id) => ui.tray.find((one) => one.id === id)).filter((one) => one != null),
      );
    };

    expect(tableEight('fill')).toBe('2 guests of Amaka Eze, Lucía and Tomás');
    expect(tableEight('everyone')).toBe('2 guests of Amaka Eze');
  });

  it('counts a household’s unnamed places as its named guest’s when that guest is not coming (sc-5223)', () => {
    expect(namesOf([CHIEF_HOUSEHOLD])).toBe('Ifeoma, Kamsi and 1 guest of Chief Okonkwo-Williams');
    expect(namesOf([restOf(CHIEF_HOUSEHOLD)])).toBe('Kamsi and 1 guest of Chief Okonkwo-Williams');
    expect(namesOf([restOf(restOf(CHIEF_HOUSEHOLD))])).toBe('1 guest of Chief Okonkwo-Williams');
  });

  it('names a waiting companion and counts the unnamed one as their host’s', () => {
    const chidi = party('Chidi', null, ['Ngozi Okeke', 'Guest of Chidi']);

    expect(namesOf([{ ...chidi, behind: true }])).toBe('Ngozi and 1 guest of Chidi Person');
  });
});

describe('accepting', () => {
  it('drops the chair of a guest seated alone after the proposal, and Accept seats only who still waits', () => {
    const was = proposed();
    const tray = was.tray.map((one) => (one.id === 'amaka' ? restOf(one) : one));
    const ui = { ...was, tray, ...tidied(was.plan, tray, was.auto) };
    const t8 = ui.plan.items.find((item) => item.id === 't8');
    const row = ui.assist?.rows.find((one) => one.table === 't8');

    expect(t8?.chairs.some((chair) => chair.proposed === 'Amaka Eze')).toBe(false);
    expect(row == null ? null : liveRow(ui.plan, row).people).toBe(2);
    expect(namesOf(ui.tray.filter((one) => one.id === 'amaka'))).toBe('2 guests of Amaka Eze');
    expect(acceptSeats(ui, ['t8']).bar?.words).toBe(
      '2 seated at Table 8. Guests aren’t told until you message them.',
    );
  });

  it('seats exactly one table, with the lasting message and Undo', () => {
    const ui = acceptSeats(proposed(), ['t8']);
    const t8 = ui.plan.items.find((item) => item.id === 't8');

    expect(t8?.chairs.filter((chair) => chair.state === 'taken')).toHaveLength(8);
    expect(ui.bar).toEqual({
      kind: 'undo',
      does: 'undo',
      words: '3 seated at Table 8. Guests aren’t told until you message them.',
    });
    expect(ui.undo?.assist?.rows.every((row) => row.at === 'pending')).toBe(true);
    expect(ui.assist?.rows.find((row) => row.table === 't8')?.at).toBe('accepted');
    expect(ui.tray.some((one) => one.id === 'amaka')).toBe(false);
  });

  it('keeps an accepted row’s guests on the row, past the next accept and a discard', () => {
    const ui = discardSeats(acceptSeats(acceptSeats(proposed(), ['t8']), ['t4']), null);
    const row = ui.assist?.rows.find((one) => one.table === 't8');

    expect(namesOf(row?.seated ?? [])).toBe('Amaka + 2');
  });

  it('carries the Not placed and Left out guests on the card, since seating them empties the tray', () => {
    const assist = proposed().assist;

    expect(assist?.notPlaced.map((one) => one.guest?.name)).toEqual(['Marta Silva']);
    expect(assist?.leftOut.map((one) => one.guest?.id)).toEqual(['kwame']);
  });

  it('leaves off a card asked again the guests seated by hand since', () => {
    const fresh = { ...freshUi(), tab: 'seat' as const };
    const gone = new Set(['kwame', 'marta', 'amaka']);
    const assist = proposedOn(
      { ...fresh, tray: fresh.tray.filter((one) => !gone.has(one.id)) },
      'everyone',
    ).assist;
    const onRows = assist?.rows.flatMap((row) => row.parties) ?? [];

    expect(assist?.notPlaced).toEqual([]);
    expect(assist?.leftOut).toEqual([]);
    expect(onRows.filter((id) => gone.has(id))).toEqual([]);
    expect(assist?.rows.every((row) => row.parties.length > 0)).toBe(true);
    expect(assist?.planned).toBeLessThanOrEqual(assist?.sent ?? 0);
  });

  it('leaves off a card asked again a party whose chairs were taken since, so its rows agree with its plan line', () => {
    const all = acceptSeats(proposed(), null);
    const ui = proposedOn({ ...all, assist: null }, 'group');
    const assist = ui.assist;
    const ten = ui.plan.items.find((item) => item.id === 't10');

    expect(assist?.rows).toEqual([]);
    expect(assist?.planned).toBe(0);
    expect(ten?.chairs.some((chair) => chair.proposed != null)).toBe(false);
  });

  it('refuses a changed table whole, seating nobody at it', () => {
    const before = changedEight(proposed());
    const ui = acceptSeats(before, ['t8']);

    expect(ui.plan).toBe(before.plan);
    expect(ui.bar).toBeNull();
    expect(ui.assist?.rows.find((row) => row.table === 't8')?.at).toBe('stale');
    expect(ui.spoken).toBe('Table 8 changed since this was proposed. Ask again for Table 8.');
  });

  it('Accept all seats the unchanged tables and refuses the changed one', () => {
    const ui = acceptSeats(changedEight(proposed()), null);

    expect(ui.bar?.words).toBe(
      '6 guests seated at 2 tables. Table 8 changed since this was proposed. Ask again for Table 8.',
    );
    expect(ui.assist?.rows.map((row) => row.at)).toEqual(['accepted', 'stale', 'accepted']);
  });

  it('Accept all leaves out a row emptied since the card arrived', () => {
    const ui = acceptSeats(emptiedEight(proposed()), null);

    expect(ui.bar?.words).toBe('6 guests seated at 2 tables.');
    expect(ui.assist?.rows.map((row) => [row.table, row.at])).toEqual([
      ['t4', 'accepted'],
      ['t8', 'pending'],
      ['t10', 'accepted'],
    ]);
  });

  it('the banner and the table words go with the last row that holds a guest', () => {
    const ui = acceptSeats(emptiedEight(proposed()), null);

    expect(assistPending(ui)).toBe(false);
    expect(tableProposedWords(ui)).toBe(', seats proposed by Auto-seat');
  });

  it('an accepted row counts its guests as the plan has them now', () => {
    const ui = acceptSeats(oneLeftFour(proposed()), ['t4']);

    expect(ui.assist?.rows.find((row) => row.table === 't4')?.people).toBe(1);
  });

  it('Undo after Accept all keeps the refused table refused', () => {
    const ui = acceptSeats(changedEight(proposed()), null);

    expect(ui.undo?.assist?.rows.map((row) => row.at)).toEqual(['pending', 'stale', 'pending']);
  });
});

describe('discarding and ending', () => {
  it('a row discarded clears its dashed seats, with no Undo', () => {
    const ui = discardSeats(proposed(), 't4');

    expect(ui.spoken).toBe('Table 4’s proposal discarded. Those 2 are back under Without a seat.');
    expect(ui.undo).toBeNull();
    expect(
      ui.plan.items.find((item) => item.id === 't4')?.chairs.some((chair) => chair.proposed),
    ).toBe(false);
    expect(ui.auto.stamps.t4).toBeUndefined();
  });

  it('counts a row’s guests as the plan has them now', () => {
    const ui = discardSeats(oneLeftFour(proposed()), 't4');

    expect(ui.spoken).toBe('Table 4’s proposal discarded. That 1 is back under Without a seat.');
    expect(ui.assist?.rows.find((row) => row.table === 't4')?.people).toBe(1);
    expect(ui.assist == null ? '' : planLine(ui.assist)).toBe(
      'A plan for 9 of 12 guests without a seat.',
    );
  });

  it('the card’s Discard with nothing handled says the whole proposal, in one line', () => {
    const ui = discardSeats(proposed(), null);

    expect(ui.spoken).toBe('This proposal is discarded. Those 9 are back under Without a seat.');
    expect(ui.assist?.said).toBe(ui.spoken);
    expect(ui.assist?.rows.map((row) => row.at)).toEqual(['cleared', 'cleared', 'cleared']);
    expect(assistPending(ui)).toBe(false);
  });

  it('the card’s Discard after a table was seated says the rest', () => {
    const ui = discardSeats(acceptSeats(proposed(), ['t8']), null);

    expect(ui.spoken).toBe(
      'The rest of this proposal is discarded. Those 6 are back under Without a seat.',
    );
    expect(ui.assist?.rows.map((row) => row.at)).toEqual(['cleared', 'accepted', 'cleared']);
  });

  it('says who proposed a table’s dashed seats', () => {
    expect(tableProposedWords(proposed())).toBe(', seats proposed by the assistant');
    expect(tableProposedWords(proposedUi(freshUi(), PRIYA, PROPOSED_AT))).toBe(
      ', seats proposed by Auto-seat',
    );
  });

  it('an Auto-seat proposal ends a card with rows pending', () => {
    const before = proposed();
    const ui = endedByAuto(proposedUi(before, PRIYA, PROPOSED_AT), before.plan);

    expect(ui.assist?.phase).toBe('ended');
    expect(assistPending(ui)).toBe(false);
  });

  it('an Auto-seat proposal leaves the card when its only pending row was emptied', () => {
    const before = emptiedEight(acceptSeats(proposed(), ['t4', 't10']));
    const ui = endedByAuto(proposedUi(before, PRIYA, PROPOSED_AT), before.plan);

    expect(ui.assist?.phase).toBe('card');
    expect(assistPending(ui)).toBe(false);
    expect(acceptSeats(ui, ['t8'])).toBe(ui);
    expect(discardSeats(ui, null).plan).toBe(ui.plan);
  });

  it('every state seeds', () => {
    expect(seatSeedOf('seatNobody').ui.tray.some((one) => one.reply === 'coming')).toBe(false);
    expect(seatSeedOf('seatAutoHas').ui.auto.by).not.toBeNull();
    expect(seatSeedOf('seatExplainsOnly').start.manage).toBe(false);
  });
});
