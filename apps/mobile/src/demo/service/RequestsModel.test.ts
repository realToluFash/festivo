import { describe, expect, it } from 'vitest';

import {
  EMPTY_FORM,
  HOST,
  ME,
  OFFLINE_ACTION,
  OFFLINE_ADD,
  STAFFED,
  THE_LEAD,
  TRAYS,
  OFFLINE_FORM,
  UNREAD_ERROR,
  actions,
  add,
  check,
  closedLine,
  decline,
  dishOptions,
  done,
  keep,
  noSeatCanChange,
  nextOrder,
  offered,
  openDecline,
  otherLine,
  ownerLine,
  readAgain,
  refusal,
  requestSeed,
  requests,
  routeLine,
  seatWhy,
  servingName,
  table12,
  table14,
  table7,
  table9,
  take,
  toggleLead,
  unreadLine,
  viewerLine,
  noticeInPlace,
} from './RequestsModel.ts';

const byId = (id: string) => {
  const r = requests().find((q) => q.id === id);
  if (r == null) throw new Error(id);
  return r;
};

describe('who has which buttons', () => {
  it('offers an open request to anyone, and its taker or service.manage closes it', () => {
    expect(actions(byId('chair'), ME)).toEqual(['take', 'decline']);
    expect(actions(byId('stew'), ME)).toEqual(['done', 'decline']);
    expect(actions(byId('blind'), ME)).toEqual([]);
    expect(actions(byId('blind'), THE_LEAD)).toEqual(['done', 'decline']);
    expect(actions(byId('bread'), THE_LEAD)).toEqual([]);
  });

  it('leaves a moment to the floor lead', () => {
    expect(actions(byId('song'), ME)).toEqual([]);
    expect(actions(byId('song'), THE_LEAD)).toEqual(['done', 'decline']);
    expect(ownerLine(byId('song'), ME)).toBe('With Ifeoma Nduka, floor lead · open 16 min');
  });

  it('gives service.manage without the floor lead no moment, but lets it close a taken request', () => {
    expect(actions(byId('song'), HOST)).toEqual([]);
    expect(actions(byId('blind'), HOST)).toEqual(['done', 'decline']);
  });

  it('names who is on it, with how long it has been open', () => {
    expect(ownerLine(byId('chair'), ME)).toBe('Nobody on it · open 12 min');
    expect(ownerLine(byId('stew'), ME)).toBe('You’re on it · open 8 min');
    expect(ownerLine(byId('blind'), ME)).toBe('Grace Udo is on it · open 6 min');
  });
});

describe('Next', () => {
  it('puts the tray in hand and a given tray first, then your requests oldest first, then the next tray', () => {
    const order = nextOrder(TRAYS, requests(), ME, STAFFED).map((i) =>
      i.kind === 'request' ? i.request.id : i.kind,
    );
    expect(order).toEqual(['inHand', 'given', 'napkin', 'chair', 'stew', 'bill', 'nextTray']);
  });

  it('never shows a moment, somebody else’s request or a closed one', () => {
    const ids = nextOrder(TRAYS, requests(), ME, STAFFED).flatMap((i) =>
      i.kind === 'request' ? [i.request.id] : [],
    );
    expect(ids).not.toContain('song');
    expect(ids).not.toContain('blind');
    expect(ids).not.toContain('bread');
    expect(ids).not.toContain('water');
  });

  it('gives the floor lead an untaken request at a station with nobody on it', () => {
    const lone = { ...byId('chair'), id: 'c', table: 'Table 12', section: 'C' };
    const ids = (v: typeof ME) =>
      nextOrder({ inHand: null, given: null, next: null }, [lone], v, STAFFED).length;
    expect(ids(THE_LEAD)).toBe(1);
    expect(ids(ME)).toBe(0);
    expect(ids(HOST)).toBe(0);
  });
});

describe('Change a plate', () => {
  it('offers a course not yet fired, and a fired one only while the seat’s order is To serve', () => {
    const t = table9();
    const courses = (n: number) => dishOptions(t, t.seats[n - 1]!).map((c) => c.course.name);
    expect(courses(1)).toEqual(['Mains', 'Dessert']);
    expect(courses(2)).toEqual(['Dessert']);
    expect(courses(6)).toEqual(['Mains', 'Dessert']);
  });

  it('leaves out what the guest has now, and lists each variant', () => {
    const t = table9();
    const mains = dishOptions(t, t.seats[0]!)[0]!.dishes.map((d) => d.dish.name);
    expect(mains).not.toContain('Grilled fish · pepper sauce');
    expect(mains).toContain('Grilled fish · groundnut sauce');
  });

  it('refuses an allergen by name, by seat where no name is returned, and allergens not stated', () => {
    const t = table9();
    const dish = (n: string) =>
      dishOptions(t, t.seats[0]!)
        .flatMap((c) => c.dishes)
        .find((d) => d.dish.name === n);
    expect(dish('Grilled fish · groundnut sauce')?.refused).toBe(
      'Not for Mrs. Funke Adeyemi · Peanut allergy',
    );
    expect(dish('Goat curry')?.refused).toBe('Not for Mrs. Funke Adeyemi · allergens not stated');
    const puff = dishOptions(t, t.seats[4]!)
      .flatMap((c) => c.dishes)
      .find((d) => d.dish.name === 'Puff-puff');
    expect(puff?.refused).toBe('Not for seat 5 · Sesame allergy');
  });

  it('refuses nothing for a diet, and says an Other allergy isn’t checked', () => {
    const t = table9();
    expect(
      dishOptions(t, t.seats[1]!)
        .flatMap((c) => c.dishes)
        .every((d) => d.refused == null),
    ).toBe(true);
    expect(
      refusal(t.seats[3]!, { name: 'Goat curry', course: 'mains', contains: null, suitable: [] }),
    ).toBeNull();
    expect(otherLine(t.seats[3]!)).toBe(
      'Adaora Eze’s other allergy, kiwi, isn’t checked against the menu.',
    );
  });

  it('says why a seat can’t be chosen, and when no seat can', () => {
    const t = table7();
    expect(seatWhy(t, t.seats[0]!)).toBe(
      'Seat 1 · nothing can change: Mains is Served, Dessert is Served.',
    );
    expect(seatWhy(t, t.seats[1]!)).toBeNull();
    expect(noSeatCanChange(t)).toBe(false);
    expect(noSeatCanChange(table7(true))).toBe(true);
  });
});

describe('Add request checks before it sends', () => {
  it('marks every blank in the form’s order', () => {
    expect(check(EMPTY_FORM, table9())).toEqual(['kind', 'words']);
    expect(check({ ...EMPTY_FORM, kind: 'plate' }, table9())).toEqual(['seat', 'words']);
    expect(check({ ...EMPTY_FORM, kind: 'plate', who: 1 }, table9())).toEqual(['dish', 'words']);
  });

  it('refuses a dish the guest can’t have, and passes a full form', () => {
    const plate = { kind: 'plate' as const, who: 1, words: 'The stew instead.' };
    expect(check({ ...plate, dish: 'Goat curry' }, table9())).toEqual(['dish']);
    expect(check({ ...plate, dish: 'Vegetable stew' }, table9())).toEqual([]);
    expect(check({ ...EMPTY_FORM, kind: 'table', words: 'A high chair.' }, table9())).toEqual([]);
  });

  it('holds Change a plate when the dishes could not be loaded, until Try again loads them', () => {
    const d = requestSeed('addPlateUnread');
    expect(check(d.form ?? EMPTY_FORM, d.table, true)).toEqual(['seat', 'dish', 'words']);
    const full = { ...d, form: { ...EMPTY_FORM, kind: 'plate' as const, who: 1, words: 'Stew.' } };
    const held = add(full);
    expect(held.wrong).toEqual(['dish']);
    expect(held.d.say).toBe(UNREAD_ERROR);
    expect(unreadLine(d.table)).toBe(`The dishes for ${d.table.name} could not be loaded.`);
    expect(UNREAD_ERROR).toBe('The new dish cannot be chosen until the dishes are loaded');
    expect(held.d.list).toHaveLength(d.list.length);
    expect(readAgain(full).unread).toBe(false);
    expect(readAgain(full).say).toBe(`The dishes for ${d.table.name} are loaded.`);
    expect(readAgain({ ...full, online: false })).toMatchObject({
      unread: true,
      refused: '',
      say: OFFLINE_FORM,
    });
    expect(add({ ...full, form: { ...full.form, kind: 'table' } }).wrong).toEqual([]);
  });

  it('keeps a seat the read rules out picked, and marks it', () => {
    const d = { ...requestSeed('addPlateUnread'), table: table7(true) };
    const picked = {
      ...d,
      form: { ...EMPTY_FORM, kind: 'plate' as const, who: 1, words: 'Stew.' },
    };
    const read = readAgain(picked);
    expect(read.form?.who).toBe(1);
    expect(add(read).wrong).toEqual(['seat']);
  });

  it('says where the request goes', () => {
    expect(routeLine({ ...EMPTY_FORM, kind: 'table' }, table9())).toBe(
      'Goes to Section B: you and Grace Udo. Whoever takes it first has it.',
    );
    expect(routeLine({ ...EMPTY_FORM, kind: 'table' }, table12())).toBe(
      'Goes to Ifeoma Nduka, floor lead. Nobody is on Section C.',
    );
    expect(routeLine({ ...EMPTY_FORM, kind: 'moment' }, table9())).toBe(
      'Goes to Ifeoma Nduka, floor lead.',
    );
    expect(routeLine({ ...EMPTY_FORM, kind: 'other' }, table14())).toBe(
      'Goes to Ifeoma Nduka, floor lead.',
    );
  });
});

describe('nobody leads the floor (sc-114607)', () => {
  const form = (kind: 'table' | 'plate' | 'moment' | 'other') => ({ ...EMPTY_FORM, kind });

  it('names nobody at a section with nobody on it, for every kind but a moment', () => {
    for (const kind of ['table', 'plate', 'other'] as const)
      expect(routeLine(form(kind), table12(), ME, null)).toBe(
        'Nobody is on Section C. Whoever on the floor takes it first has it.',
      );
  });

  it('names no section at a table on none', () => {
    expect(routeLine(form('table'), table14(), ME, null)).toBe(
      'This table is not on a section. Whoever on the floor takes it first has it.',
    );
  });

  it('sends a moment to whoever manages service', () => {
    expect(routeLine(form('moment'), table9(), ME, null)).toBe(
      'Goes to whoever manages service, who marks it Done or declines it. Nobody takes it.',
    );
    expect(ownerLine(byId('song'), ME, null)).toBe('With whoever manages service · open 16 min');
  });

  it('leaves a staffed section as it is', () => {
    expect(routeLine(form('table'), table9(), ME, null)).toBe(
      routeLine(form('table'), table9(), ME),
    );
  });

  it('never leaves an empty name, comma or section in a line', () => {
    for (const t of [table9(), table12(), table14()])
      for (const kind of ['table', 'plate', 'moment', 'other'] as const) {
        const line = routeLine(form(kind), t, ME, null);
        expect(line).not.toMatch(/ ,|Section \.|Section null|undefined|null/);
      }
  });

  it('gives service.manage Done and Decline on a moment, and service.work none', () => {
    expect(actions(byId('song'), HOST, null)).toEqual(['done', 'decline']);
    expect(actions(byId('song'), ME, null)).toEqual([]);
    expect(actions(byId('song'), HOST)).toEqual([]);
  });

  it('opens the no-lead states with nobody leading', () => {
    const d = requestSeed('noLeadMoment');
    expect(d.lead).toBeNull();
    expect(offered(byId('song'), d)).toEqual(['done', 'decline']);
    expect(viewerLine(d)).toBe('You have service.manage. Nobody leads the floor.');
    expect(requestSeed('noLeadAddNoSection').table.section).toBeNull();
  });

  it('gives the lead their own view back when the switch makes them lead again', () => {
    const lead = { ...requestSeed('addPlateUnread'), viewer: THE_LEAD };
    const nobody = toggleLead(lead);
    expect(nobody.lead).toBeNull();
    expect(nobody.viewer).toEqual(HOST);
    const back = toggleLead(nobody);
    expect(back.lead).toBe('Ifeoma Nduka');
    expect(back.viewer).toEqual(THE_LEAD);
    expect(toggleLead(toggleLead(requestSeed('addPlateUnread'))).viewer).toEqual(ME);
  });
});

describe('what each action does to a request', () => {
  it('refuses every action offline and leaves the list as it was', () => {
    const off = requestSeed('offline');
    for (const next of [
      take(off, 'chair'),
      done(off, 'stew'),
      openDecline(off, 'stew'),
      decline({ ...off, declining: 'stew', reason: 'Out of stew.' }),
    ]) {
      expect(next.list).toEqual(off.list);
      expect(next.refused).toBe(OFFLINE_ACTION);
    }
    const adding = { ...off, form: { ...EMPTY_FORM, kind: 'table' as const, words: 'Water.' } };
    const added = add(adding).d;
    expect(added.list).toEqual(off.list);
    expect(added.refused).toBe(OFFLINE_ADD);
  });

  it('takes, closes and declines with who and when', () => {
    const d = take(requestSeed('untaken'), 'chair');
    expect(d.list.find((r) => r.id === 'chair')?.owner).toBe(ME.name);
    const closed = done(d, 'chair').list.find((r) => r.id === 'chair')?.closed;
    expect(closed).toEqual({ outcome: 'Done', by: ME.name, at: '20:24' });
    const declined = decline({ ...openDecline(d, 'chair'), reason: '  None left.  ' });
    expect(declined.list.find((r) => r.id === 'chair')?.closed).toEqual({
      outcome: 'Declined',
      by: ME.name,
      at: '20:24',
      reason: 'None left.',
    });
  });

  it('refuses a blank reason and keeps the request open', () => {
    const d = { ...openDecline(requestSeed('yours'), 'chair'), reason: '   ' };
    const next = decline(d);
    expect(next.reasonWrong).toBe(true);
    expect(next.declining).toBe('chair');
    expect(next.list.find((r) => r.id === 'chair')?.closed).toBeUndefined();
  });

  it('records the other person’s close when they closed it first', () => {
    const d = requestSeed('closedFirst');
    expect(d.list.find((r) => r.id === 'chair')?.closed).toEqual({
      outcome: 'Done',
      by: 'Grace Udo',
      at: '20:23',
    });
    expect(d.notice.chair).toBe('Not closed. Grace Udo closed this request at 20:23.');
  });

  it('refuses I’ll do it on a request closed first, keeping that close and taking nothing (sc-215491)', () => {
    const d = requestSeed('takeClosed');
    const chair = d.list.find((r) => r.id === 'chair')!;
    expect(chair.closed).toEqual({ outcome: 'Done', by: 'Grace Udo', at: '20:23' });
    expect(chair.owner).toBeNull();
    expect(offered(chair, d)).toEqual([]);
    expect(d.notice.chair).toBe('Not taken. Grace Udo closed this request at 20:23.');
    expect(requestSeed('takeClosedUnnamed').notice.chair).toBe(
      'Not taken. Someone closed this request at 20:23.',
    );
  });

  it('leaves an older notice as it was when I’ll do it or Done is refused beside it (sc-219938)', () => {
    for (const [state, press, line] of [
      ['takeClosedOlder', take, 'Not taken. Grace Udo closed this request at 20:23.'],
      ['closedFirstOlder', done, 'Not closed. Grace Udo closed this request at 20:23.'],
    ] as const) {
      const before = requestSeed(state);
      const older = noticeInPlace(before, 'chair');
      expect(older).toBe('Not taken. Kemi Bello closed this request at 20:21.');
      expect(noticeInPlace(before, 'blind')).toBeNull();
      const after = press(before, 'blind');
      expect(noticeInPlace(after, 'blind')).toBe(line);
      expect(noticeInPlace(after, 'chair')).toBe(older);
      expect(noticeInPlace({ ...after, view: 'next' }, 'blind')).toBeNull();
    }
  });

  it('puts no notice in a card’s place when the request is still open or the press went through', () => {
    expect(noticeInPlace(requestSeed('takeFailed'), 'chair')).toBeNull();
    expect(noticeInPlace(done(requestSeed('yours'), 'chair'), 'chair')).toBeNull();
  });

  it('says Someone in both closed rows and the notice when the closer’s name was erased', () => {
    const rows = requestSeed('closedUnnamed').list.filter(
      (r) => r.table === 'Table 9' && r.closed != null,
    );
    expect(rows.map(closedLine)).toEqual(['Declined · Someone · 20:23', 'Done · Someone · 20:05']);
    expect(rows[0]?.closed?.reason).toBe('No high chair left. Offered a booster cushion.');
    const first = requestSeed('closedFirstUnnamed');
    expect(first.notice.chair).toBe('Not closed. Someone closed this request at 20:23.');
    expect(closedLine(first.list.find((r) => r.id === 'chair')!)).toBe('Done · Someone · 20:23');
  });

  it('leaves a request nobody’s when I’ll do it fails, says so on its card, and takes it on a second try', () => {
    const failed = requestSeed('takeFailed');
    const chair = failed.list.find((r) => r.id === 'chair')!;
    expect(chair.owner).toBeNull();
    expect(offered(chair, failed)).toEqual(actions(chair, failed.viewer));
    expect(failed.notice.chair).toBe('The request was not taken. Try again.');
    expect(failed.refused).toBe('');
    const again = take(failed, 'chair');
    expect(again.list.find((r) => r.id === 'chair')?.owner).toBe(ME.name);
    expect(again.notice.chair).toBeUndefined();
  });

  it('closes a request declined or done after a failed take, with no notice left on it', () => {
    const failed = requestSeed('takeFailed');
    const declined = decline({ ...openDecline(failed, 'chair'), reason: 'No high chair left.' });
    expect(declined.list.find((r) => r.id === 'chair')?.closed?.outcome).toBe('Declined');
    expect(declined.notice.chair).toBeUndefined();
    const closed = done({ ...failed, viewer: THE_LEAD }, 'chair');
    expect(closed.list.find((r) => r.id === 'chair')?.closed?.outcome).toBe('Done');
    expect(closed.notice.chair).toBeUndefined();
  });

  it('keeps a request open when Done fails, says so on its card, and closes it on a second try', () => {
    const failed = requestSeed('closeFailed');
    const chair = failed.list.find((r) => r.id === 'chair')!;
    expect(chair.closed).toBeUndefined();
    expect(offered(chair, failed)).toEqual(actions(chair, failed.viewer));
    expect(failed.notice.chair).toBe('The request was not closed. Try again.');
    const again = done(failed, 'chair');
    expect(again.list.find((r) => r.id === 'chair')?.closed?.outcome).toBe('Done');
    expect(again.notice.chair).toBeUndefined();
  });

  it('keeps the decline and its reason open when Decline request fails, and declines on a second try', () => {
    const failed = requestSeed('declineFailed');
    expect(failed.list.find((r) => r.id === 'chair')?.closed).toBeUndefined();
    expect(failed.declining).toBe('chair');
    expect(failed.reason).toBe('No high chair left. Offered a booster cushion.');
    expect(failed.notice.chair).toBe('The request was not closed. Try again.');
    const again = decline(failed);
    expect(again.declining).toBeNull();
    expect(again.list.find((r) => r.id === 'chair')?.closed?.outcome).toBe('Declined');
    expect(again.notice.chair).toBeUndefined();
  });

  it('puts the card back as it was when Keep it follows a failed decline', () => {
    const kept = keep(requestSeed('declineFailed'));
    expect(kept.declining).toBeNull();
    expect(kept.notice.chair).toBeUndefined();
    expect(kept.list.find((r) => r.id === 'chair')?.closed).toBeUndefined();
  });

  it('withholds Done after a refusal, keeps Decline, and names the course from the menu', () => {
    for (const state of ['refusedStage', 'refusedFlag'] as const) {
      const d = requestSeed(state);
      const stew = d.list.find((r) => r.id === 'stew')!;
      expect(stew.closed).toBeUndefined();
      expect(offered(stew, d)).toEqual(['decline']);
    }
    expect(requestSeed('refusedStage').notice.stew).toBe(
      'Not changed. Seat 1’s Mains became Dishing before Done, so it can’t change now. The request is still open.',
    );
  });

  it('adds a request open to the section, and keeps a form with blanks', () => {
    const d = { ...requestSeed('add') };
    expect(add(d).d.list).toEqual(d.list);
    const full = { ...d, form: { ...EMPTY_FORM, kind: 'table' as const, words: ' Water. ' } };
    const added = add(full).d;
    expect(added.form).toBeNull();
    expect(added.list.at(-1)).toMatchObject({
      table: 'Table 9',
      kind: 'table',
      words: 'Water.',
      owner: null,
    });
  });

  it('heads the screen with the course in service, by its menu name', () => {
    expect(servingName(table9().courses)).toBe('Mains');
    expect(servingName(table7().courses)).toBe('Dessert');
  });
});
