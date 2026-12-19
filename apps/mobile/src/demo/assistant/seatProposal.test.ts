import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type Action, reduce } from '../seating/SeatingActs.ts';
import { type Seating, chairWord } from '../seating/SeatingModel.ts';
import { sampleItems, sampleTray } from '../seating/SeatingSample.ts';
import { planningOf } from '../seating/SeatingStart.ts';
import { opened } from './seatHeld.ts';
import {
  LEFT_OUT_FR,
  type Plan,
  SEAT_STATE_NAMES,
  SP,
  SP_FR,
  accept,
  acceptable,
  chipWords,
  chipsOf,
  colleagueSeats,
  comingWithout,
  discard,
  endedByAuto,
  groupChip,
  hasPending,
  liveMarks,
  markedOn,
  namesOf,
  offerOf,
  pendingMarks,
  pendingPeople,
  planLine,
  proposalFor,
  proposedIn,
  proposedLine,
  proposedName,
  proposedWord,
  seatAsked,
  seatRefreshPlace,
  seatStart,
  seatStateOf,
  seatedOn,
  sideBySide,
  undone,
  unseatedOn,
} from './seatProposal.ts';

const plan = (): Plan => ({ items: sampleItems(false), tray: sampleTray(false) });

describe('what the empty conversation offers (sc-3993)', () => {
  const on = { manage: true, draftingOn: true, without: 12, autoProposal: false };

  it('offers the chips to a person with seating.manage', () => {
    expect(offerOf(on)).toBe('chips');
  });

  it('is Explains only without seating.manage, whatever else holds', () => {
    expect(offerOf({ ...on, manage: false, draftingOn: false, without: 0 })).toBe('explainsOnly');
  });

  it('is Questions only out of credits, before Nobody to seat', () => {
    expect(offerOf({ ...on, draftingOn: false, without: 0 })).toBe('questionsOnly');
  });

  it('says Nobody to seat, then Auto-seat has a proposal', () => {
    expect(offerOf({ ...on, without: 0, autoProposal: true })).toBe('nobody');
    expect(offerOf({ ...on, autoProposal: true })).toBe('autoHas');
  });

  it('names the group with most people without a seat, and drops its chip with none', () => {
    const tray = sampleTray(false);
    expect(groupChip(tray)).toBe('Friends');
    expect(chipWords('group', tray, null)).toBe('Seat the Friends');
    expect(chipsOf(tray)).toEqual(['everyone', 'group', 'fill']);
    expect(chipsOf([])).toEqual(['everyone', 'fill']);
  });

  it('leaves a guest who is not coming out of every count', () => {
    const tray = sampleTray(false).map((party) => ({ ...party, reply: 'No reply' as const }));
    expect(comingWithout(tray)).toBe(0);
    expect(groupChip(tray)).toBeNull();
  });

  it('gives a typed ask to seat people the card, and a question none', () => {
    expect(seatAsked('Seat everyone, families together, Adaeze near a door')).toBe(true);
    expect(seatAsked('Who has not replied?')).toBe(false);
  });
});

describe('the card', () => {
  it('proposes free chairs only, one row per table in the room’s order', () => {
    const card = proposalFor(plan(), 'everyone');
    expect(card.rows.map((row) => row.table)).toEqual(['t4', 't8', 't10']);
    expect(card.rows.map((row) => row.people)).toEqual([2, 3, 4]);
    expect(planLine(card)).toBe('A plan for 9 of 12 guests without a seat.');
    expect(card.notPlaced.map((one) => one.party)).toEqual(['marta']);
    expect(card.leftOut).toEqual([{ party: 'kwame', reason: 'apart' }]);
  });

  it('says over 500 as the bound sent', () => {
    const card = proposalFor(plan(), 'everyone', { sent: 500, total: 640 });
    expect(planLine(card)).toBe('A plan for 9 of 500 guests without a seat.');
  });

  it('draws a proposed chair as free, so every count stays as it was', () => {
    const marks = pendingMarks(plan(), proposalFor(plan(), 'everyone'));
    const items = markedOn(plan().items, marks);
    const t10 = items.find((it) => it.id === 't10');
    expect(t10 == null ? 0 : proposedIn(t10)).toBe(4);
    expect(t10?.chairs[0]).toEqual({ state: 'empty', who: null, proposed: 'Inês Duarte' });
    expect(t10 == null ? '' : chairWord(t10, 0)).toBe('Proposed: Inês');
    expect(markedOn(items, []).every((it) => proposedIn(it) === 0)).toBe(true);
  });

  it('reads a proposed chair with the table where nothing else names it', () => {
    expect(proposedName(1, 'Inês Duarte', 'Table 10')).toBe('Table 10, Seat 1, Proposed: Inês');
    expect(proposedName(2, 'Guest of Amaka Eze', null)).toBe(
      'Seat 2, Proposed: held for a companion',
    );
  });

  it('says a proposed chair for an unnamed companion is held for them, as the List does', () => {
    expect(proposedWord('Guest of Amaka Eze')).toBe('Proposed: held for a companion');
    expect(proposedWord('Inês Duarte')).toBe('Proposed: Inês');
  });

  it('counts the unnamed companions after the names on a table’s proposed line', () => {
    expect(proposedLine(['Inês Duarte', 'Rui Costa'])).toBe('Proposed: Inês, Rui');
    expect(proposedLine(['Amaka Eze', 'Guest of Amaka Eze', 'Guest of Amaka Eze'])).toBe(
      'Proposed: Amaka + 2',
    );
    expect(proposedLine(['Guest of Amaka Eze'])).toBe('Proposed: held for a companion');
    expect(proposedLine(['Guest of Amaka Eze', 'Guest of Amaka Eze'])).toBe(
      'Proposed: held for 2 companions',
    );
    expect(proposedLine([])).toBeNull();
  });

  it('counts each companion after the guest they came with, at a mixed table', () => {
    expect(
      proposedLine([
        'Amaka Eze',
        'Guest of Amaka Eze',
        'Guest of Amaka Eze',
        'Lucía Romero',
        'Tomás Romero',
      ]),
    ).toBe('Proposed: Amaka + 2, Lucía, Tomás');
  });

  it('names the guest in full where the companions sit without them, as the tray does', () => {
    expect(
      proposedLine(['Guest of Amaka Eze', 'Guest of Amaka Eze', 'Lucía Romero', 'Tomás Romero']),
    ).toBe('Proposed: 2 guests of Amaka Eze, Lucía, Tomás');
    expect(
      proposedLine([
        'Ifeoma Okonkwo-Williams',
        'Kamsi Okonkwo-Williams',
        'Guest of Chief Okonkwo-Williams',
      ]),
    ).toBe('Proposed: Ifeoma, Kamsi, 1 guest of Chief Okonkwo-Williams');
  });

  it('reads the sample’s proposed lines and card rows with each count after its guest', () => {
    const lineAt = (asked: 'fill' | 'group', table: string) => {
      const items = markedOn(plan().items, pendingMarks(plan(), proposalFor(plan(), asked)));
      const it = items.find((one) => one.id === table);
      return proposedLine(
        (it?.chairs ?? []).flatMap((c) =>
          c.state === 'empty' && c.proposed != null ? [c.proposed] : [],
        ),
      );
    };
    expect(lineAt('fill', 't8')).toBe('Proposed: Amaka + 2, Lucía, Tomás');
    expect(lineAt('group', 't10')).toBe('Proposed: Kwame + 1, Inês, Rui, Lucía, Tomás');

    const row = proposalFor(plan(), 'fill').rows.find((one) => one.table === 't8');
    expect(namesOf(row?.marks ?? [])).toBe('Amaka + 2, Lucía and Tomás');
  });

  it('seats one table and says so, with nobody told', () => {
    const card = proposalFor(plan(), 'everyone');
    const done = accept(plan(), card, 't8');
    expect(done?.words).toBe('3 seated at Table 8. Guests aren’t told until you message them.');
    expect(done?.seat).toHaveLength(3);
    const after = seatedOn(plan(), done?.seat ?? []);
    expect(after.tray.some((party) => party.id === 'amaka')).toBe(false);
    expect(after.items.find((it) => it.id === 't8')?.chairs[5]).toEqual({
      state: 'taken',
      who: 'Amaka Eze',
    });
  });

  it('refuses a table changed since, and seats the rest with Accept all', () => {
    const card = proposalFor(plan(), 'everyone');
    const changed = seatedOn(plan(), colleagueSeats(plan(), 't8'));
    const done = accept(changed, card, null);
    expect(done?.words).toBe(
      '6 guests seated at 2 tables. Table 8 changed since this was proposed. Ask again for Table 8.',
    );
    expect(done?.card.rows.map((row) => row.at)).toEqual(['accepted', 'stale', 'accepted']);
  });

  it('says both receipts in French beside Annuler, as the app’s fr.json words them', () => {
    const words = (
      JSON.parse(readFileSync(join('src', 'i18n', 'locales', 'fr.json'), 'utf8')) as {
        seatAssist: Record<string, string>;
      }
    ).seatAssist;
    const card = proposalFor(plan(), 'everyone');
    expect(accept(plan(), card, 't8', SP_FR)?.words).toBe(
      words['seatedAt_other']?.replace('{{table}}', 'Table 8').replace('{{count, number}}', '3'),
    );
    const changed = seatedOn(plan(), colleagueSeats(plan(), 't8'));
    expect(accept(changed, card, null, SP_FR)?.words).toBe(
      `${words['seatedAll']?.replace('{{guests}}', '6 invités').replace('{{tables}}', '2 tables')} Table 8 a changé depuis la proposition. Redemandez-moi pour Table 8.`,
    );
    expect(SP_FR.undo).toBe('Annuler');
    expect(seatStart('seatAcceptedFr')).toMatchObject({ fr: true });
    expect(seatStart('seatAllOneRefusedFr')).toMatchObject({ fr: true });
  });

  it('counts Accept all by the guests still pending', () => {
    const card = proposalFor(plan(), 'everyone');
    expect(SP.acceptAll(acceptable(plan(), card))).toBe('Accept all (9 guests)');
  });

  it('takes a guest a colleague seats off the card, live', () => {
    const card = proposalFor(plan(), 'everyone');
    const after = seatedOn(plan(), colleagueSeats(plan(), 't7'));
    expect(pendingPeople(after, card)).toBe(7);
    expect(planLine(card)).toBe('A plan for 9 of 12 guests without a seat.');
  });

  it('keeps the companions of a guest seated alone by hand proposed, and Accept seats only them', () => {
    const card = proposalFor(plan(), 'everyone');
    const m = [
      { type: 'pick', id: 'amaka' },
      { type: 'tapItem', id: 't4' },
      { type: 'seatJust' },
    ].reduce(
      (one: Seating, action) => reduce(one, action as Action),
      planningOf('plan', 'landscape'),
    );
    const after: Plan = { items: m.items, tray: m.tray };
    const row = card.rows.find((one) => one.table === 't8');
    const left = row == null ? [] : liveMarks(after, row);
    expect(namesOf(left)).toBe('2 guests of Amaka Eze');
    expect(planLine(card)).toBe('A plan for 9 of 12 guests without a seat.');

    const done = accept(after, card, 't8');
    expect(done?.words).toBe('2 seated at Table 8. Guests aren’t told until you message them.');
    const seated = seatedOn(after, done?.seat ?? []);
    expect(seated.tray.some((party) => party.lead === 'Guest of Amaka Eze')).toBe(false);
    expect(
      seated.items.find((it) => it.id === 't8')?.chairs.filter((c) => c.who === 'Amaka Eze'),
    ).toEqual([]);

    const settled = done?.card.rows.find((one) => one.table === 't8');
    expect(settled?.at).toBe('accepted');
    expect(namesOf(settled?.marks ?? [])).toBe('2 guests of Amaka Eze');
    expect(settled?.people).toBe(2);

    const reopened = undone(done?.card ?? card, ['t8']).rows.find((one) => one.table === 't8');
    expect(reopened?.at).toBe('pending');
    expect(namesOf(reopened == null ? [] : liveMarks(after, reopened))).toBe(
      '2 guests of Amaka Eze',
    );
  });

  it('leaves a row with nobody left in it out of Accept all', () => {
    const card = proposalFor(plan(), 'everyone');
    const m = [
      { type: 'pick', id: 'amaka' },
      { type: 'tapItem', id: 'rowA' },
    ].reduce(
      (one: Seating, action) => reduce(one, action as Action),
      planningOf('plan', 'landscape'),
    );
    const after: Plan = { items: m.items, tray: m.tray };
    const row = card.rows.find((one) => one.table === 't8');
    expect(row == null ? [] : liveMarks(after, row)).toEqual([]);

    const done = accept(after, card, null);
    expect(done?.card.rows.map((one) => one.at)).toEqual(['accepted', 'pending', 'accepted']);
    expect(done?.card.rows.some((one) => one.at === 'accepted' && one.people === 0)).toBe(false);
    expect(done?.words).toBe(SP.seatedAll(done?.seat.length ?? 0, 2));
    expect(accept(after, card, 't8')).toBeNull();
    expect(endedByAuto(after, done?.card ?? null)?.phase).toBe('card');
    expect(planLine(done?.card ?? card)).toBe('A plan for 9 of 12 guests without a seat.');
  });

  it('names only the guests an accepted row seated, once a colleague took some of its guests', () => {
    const card = proposalFor(plan(), 'everyone');
    const after = seatedOn(plan(), colleagueSeats(plan(), 't7'));
    const done = accept(after, card, 't10');
    const settled = done?.card.rows.find((one) => one.table === 't10');
    expect(settled?.at).toBe('accepted');
    expect(settled?.marks.map((mark) => mark.who)).not.toContain('Inês Duarte');
    expect(settled?.people).toBe(settled?.marks.length);
    expect(done?.seat.filter((mark) => mark.table === 't10')).toEqual(settled?.marks);
  });

  it('puts the seats back on Undo, and opens their row again', () => {
    const card = proposalFor(plan(), 'everyone');
    const done = accept(plan(), card, 't4');
    const seated = seatedOn(plan(), done?.seat ?? []);
    const sophie = plan().tray.filter((party) => party.id === 'sophie');
    const back = unseatedOn(seated, done?.seat ?? [], sophie);
    expect(back.tray.map((party) => party.id).sort()).toEqual(
      plan()
        .tray.map((party) => party.id)
        .sort(),
    );
    expect(undone(done?.card ?? card, ['t4']).rows[0]?.at).toBe('pending');
  });

  it('discards a row and the card in their two forms', () => {
    const card = proposalFor(plan(), 'everyone');
    expect(discard(plan(), card, 't4')?.words).toBe(
      'Table 4’s proposal discarded. Those 2 are back under Without a seat.',
    );
    expect(discard(plan(), card, null)?.words).toBe(
      'This proposal is discarded. Those 9 are back under Without a seat.',
    );
    const one = accept(plan(), card, 't8');
    expect(one == null ? null : discard(plan(), one.card, null)?.words).toBe(
      'The rest of this proposal is discarded. Those 6 are back under Without a seat.',
    );
    expect(hasPending(plan(), discard(plan(), card, null)?.card ?? null)).toBe(false);
  });

  it('ends the card when Auto-seat proposes, and its chairs go', () => {
    const ended = endedByAuto(plan(), proposalFor(plan(), 'everyone'));
    expect(ended?.phase).toBe('ended');
    expect(pendingMarks(plan(), ended)).toEqual([]);
  });
});

describe('the demo’s states', () => {
  it('opens every state, and an unknown one on the chips', () => {
    expect(SEAT_STATE_NAMES).toHaveLength(26);
    for (const state of SEAT_STATE_NAMES) expect(seatStart(state).name).not.toBe('');
    expect(seatStateOf('nonsense')).toBe('seatEmpty');
  });

  it('opens on the planning sample on a phone too, where the web’s chairs are', () => {
    const phone = planningOf('plan', 'phone');
    expect(phone.tray.map((party) => party.id)).toEqual(sampleTray(false).map((p) => p.id));
    expect(planningOf('everyoneSeated', 'phone').tray).toEqual([]);
  });
});

describe('the closed bar and the Why line at the largest text (sc-147449, QA #178116)', () => {
  const fr = JSON.parse(readFileSync(join('src', 'i18n', 'locales', 'fr.json'), 'utf8')) as {
    seatAssist: Record<string, string>;
  };
  const demo = readFileSync(join('src', 'demo', 'assistant', 'SeatProposal.tsx'), 'utf8');
  const bar = demo.slice(
    demo.indexOf('export function SeatBar('),
    demo.indexOf('export function useSeatBarRoom('),
  );

  it('keeps the fr Left out colon with its label, as fr.json words it (QA #192617)', () => {
    expect(LEFT_OUT_FR.label).toBe('Hors proposition\u00a0:');
  });

  it('offers the refresh control on the closed states only (#187603)', () => {
    const refreshing = SEAT_STATE_NAMES.filter((name) => seatStart(name).refreshes);
    expect(refreshing).toEqual([
      'seatClosed',
      'seatClosedFr',
      'seatClosedOverview',
      'seatClosedOverviewFr',
    ]);
  });

  it('steps Refresh Seating aside while the plan reloads under a stacked bar, and starts from its top edge (qa3 #194481)', () => {
    expect(seatRefreshPlace(true, true)).toBe('aside');
    expect(seatRefreshPlace(false, true)).toBe('shown');
    expect(seatRefreshPlace(true, false)).toBe('shown');
    const refresh = demo.slice(
      demo.indexOf('export function useSeatRefresh('),
      demo.indexOf('export function SeatBar('),
    );
    expect(refresh).toContain('testID="seat.demo.refreshBlock"');
    expect(refresh).toContain('atAccessibilitySizes(fontScale)');
  });

  it('has the closed states with ‹ Overview as the product has it, in English and French (Clarified 18 Dec)', () => {
    expect(seatStart('seatClosed')).toMatchObject({ overviewBack: false });
    expect(seatStart('seatClosedOverview')).toMatchObject({
      open: false,
      fr: false,
      overviewBack: true,
    });
    expect(seatStart('seatClosedOverviewFr')).toMatchObject({
      open: false,
      fr: true,
      overviewBack: true,
    });
  });

  it('has a closed state in French, in the app’s own fr words', () => {
    expect(seatStart('seatClosedFr')).toMatchObject({ open: false, fr: true });
    const words = fr.seatAssist;
    expect(SP_FR.why).toBe(words['why']);
    expect(SP_FR.barLine).toBe(words['barLine']);
    expect(SP_FR.review).toBe(words['review']);
    expect(SP_FR.bar(12)).toBe(words['bar_other']?.replace('{{count, number}}', '12'));
    expect(SP_FR.bar(1)).toBe(words['bar_one']?.replace('{{count, number}}', '1'));
  });

  it('draws the fr card’s buttons, labels and banner in the app’s fr words (#193697)', () => {
    expect(SP_FR.acceptAll(12)).toBe('Tout accepter (12 invités)');
    expect(SP_FR.acceptAll(1)).toBe('Tout accepter (1 invité)');
    expect(SP_FR.discard).toBe('Écarter');
    expect(SP_FR.acceptAt('Table 4')).toBe('Accepter Table 4');
    expect(SP_FR.discardAt('Table 4')).toBe('Écarter Table 4');
    expect(SP_FR.planFor(9, 12)).toBe('Un plan pour 9 sur 12 invités sans place.');
    expect(SP_FR.banner).toBe(fr.seatAssist.banner);
    expect(SP_FR.withProposal).toBe('Assistant · proposition');
    expect(SP_FR.leftOut).toBe('Laissés de côté');
  });

  it('sets Accept all and Discard side by side only from a 600 pt card below the accessibility sizes (#193697)', () => {
    expect(sideBySide(372, 1)).toBe(false);
    expect(sideBySide(599, 1)).toBe(false);
    expect(sideBySide(600, 1)).toBe(true);
    expect(sideBySide(600, 1.69)).toBe(true);
    expect(sideBySide(600, 1.7)).toBe(false);
    expect(sideBySide(820, 2)).toBe(false);
  });

  it('reads a discarded row and the ended card in the app’s fr words', () => {
    const words = fr.seatAssist;
    expect(SP_FR.autoEnded).toBe(words.autoEnded);
    const row = (key: string, count: number) =>
      (words as Record<string, string>)[key]
        ?.replace('{{table}}', 'Table 4')
        .replace('{{count, number}}', String(count));
    expect(SP_FR.discardedRow('Table 4', 3)).toBe(row('discardedRow_other', 3));
    expect(SP_FR.discardedRow('Table 4', 1)).toBe(row('discardedRow_one', 1));
    expect(SP_FR.discardedCard(2)).toBe(row('discardedCard_other', 2));
    expect(SP_FR.discardedAll(2)).toBe(row('discardedRest_other', 2));
    expect(SP_FR.discardedRow('Table 4', 3)).toMatch(/^Proposition pour Table 4 écartée\. 3 /u);
    expect(discard(plan(), proposalFor(plan(), 'everyone'), 't4', SP_FR)?.words).toBe(
      row('discardedRow_other', 2),
    );
  });

  it('keeps the card’s own discard line in fr when its Écarter is pressed (#7793)', () => {
    const closed = seatStart('seatClosedFr');
    const all = opened({ ...closed, then: [{ kind: 'discard', table: null }] });
    expect(all.card?.said).toBe(SP_FR.discardedCard(9));
    const rest = opened({
      ...closed,
      then: [
        { kind: 'accept', table: 't8' },
        { kind: 'discard', table: null },
      ],
    });
    expect(rest.card?.said).toBe(SP_FR.discardedAll(9 - (rest.seated[0]?.marks.length ?? 0)));
    const en = opened({ ...seatStart('seatClosed'), then: [{ kind: 'discard', table: null }] });
    expect(en.card?.said).toBe(SP.discardedCard(9));
  });

  it('stacks the bar from the accessibility sizes, Review full width, its words capped at twice', () => {
    expect(bar).toContain('const stacked = atAccessibilitySizes(fontScale);');
    expect(bar).toContain('full={stacked}');
    expect(bar).toMatch(
      /maxFontSizeMultiplier=\{BAR_TEXT_CAP\}[\s\S]*maxFontSizeMultiplier=\{BAR_TEXT_CAP\}/u,
    );
    expect(demo).toContain('const BAR_TEXT_CAP = 2;');
  });

  it('gives Seating room for the bar as tall as it is drawn', () => {
    expect(bar).toContain('onLayout={inPage ? undefined : measured}');
    for (const file of ['SeatingPhone.tsx', 'SeatingTablet.tsx'])
      expect(readFileSync(join('src', 'demo', 'seating', file), 'utf8')).toContain(
        'const barRoom = useSeatBarRoom();',
      );
  });

  it('lifts the bar over Seating’s Undo bar by the Undo bar’s drawn height on a phone', () => {
    const phone = readFileSync(join('src', 'demo', 'seating', 'SeatingPhone.tsx'), 'utf8');
    expect(phone).toContain('onLayout={undoMeasured}');
    expect(phone).toContain('bottom={foot + PHONE_TAB_BAR + tokens.spaceSm + undoRoom}');
    expect(phone).toContain('barFoot + (barFoot > 0 ? undoRoom : 0)');
  });

  it('draws the bar in a phone’s page under the heading and Refreshing… from the accessibility sizes (qa #195275)', () => {
    const phone = readFileSync(join('src', 'demo', 'seating', 'SeatingPhone.tsx'), 'utf8');
    expect(phone).toContain('const barInPage = atAccessibilitySizes(fontScale);');
    expect(phone).toContain('{!guest && !barInPage && (');
    expect(phone).toMatch(
      /\{seatRefresh\.ownLine\}\s*\{barInPage && <SeatBar inPage \/>\}\s*<Body/u,
    );
    expect(bar).toContain('onLayout={inPage ? undefined : measured}');
  });

  it('puts a label on its own line over its reason from the accessibility sizes', () => {
    const labelled = demo.slice(demo.indexOf('function Labelled('), demo.indexOf('function Line('));
    expect(labelled).toContain('const stacked = atAccessibilitySizes(fontScale);');
    expect(labelled).toContain('stacked && styles.labelledStacked');
    expect(demo).toContain("labelledStacked: { flexDirection: 'column' },");
  });

  it('renders the accepted message in the receipt and shows Undo while available', () => {
    expect(demo).toContain("from '../../components/assistant/SeatReceipt.tsx'");
    expect(demo).toContain('<SeatReceipt');
    expect(demo).toContain('onUndo={seat.said.key != null ? seat.undo : null}');
  });

  it('wraps the receipt message between words from AX1, stepping down rather than break one (sc-147449)', () => {
    const receipt = readFileSync(join('src', 'components', 'assistant', 'SeatReceipt.tsx'), 'utf8');
    expect(receipt).toContain("import { GrownWords } from '../Title.tsx';");
    expect(receipt).toMatch(
      /<GrownWords\s+size=\{SEAT_SMALL_TEXT_SIZE\}\s+weight="semibold"\s+style=\{styles\.text\}\s+room=\{room\}\s*>\s*\{words\}/u,
    );
    expect(receipt).toContain('onLayout={(event) => setRoom(event.nativeEvent.layout.width)}');
    expect(receipt).not.toContain('maxFontSizeMultiplier');
  });

  it('renders the demo table header and pending status with the product components', () => {
    const row = demo.slice(demo.indexOf('function RowView('), demo.indexOf('function Out('));
    expect(demo).toContain("from '../../components/assistant/SeatRowHeading.tsx'");
    expect(row).toContain('<SeatRowHeading');
    expect(row).toContain('<SeatProposedStatus label={words.proposed} />');
  });
});

describe('the phone’s room card draws no proposed chair (sc-147449, sc-4027)', () => {
  const room = readFileSync(join('src', 'demo', 'seating', 'SeatingRoom.tsx'), 'utf8');
  const card = room.slice(room.indexOf('export function RoomCard('));

  it('hands its drawing the tables with every proposal taken off', () => {
    expect(card).toMatch(
      /const unproposed = useMemo\(\(\) => markedOn\(m\.items, \[\]\), \[m\.items\]\);/u,
    );
    expect(card).toMatch(/<RoomDrawing[^>]*items=\{unproposed\}/u);
    expect(card).not.toMatch(/items=\{m\.items\}/u);
  });

  it('leaves no table ringed once the proposal is taken off', () => {
    const marked = markedOn(plan().items, pendingMarks(plan(), proposalFor(plan(), 'everyone')));
    expect(marked.some((it) => proposedIn(it) > 0)).toBe(true);
    expect(markedOn(marked, []).every((it) => proposedIn(it) === 0)).toBe(true);
  });
});
