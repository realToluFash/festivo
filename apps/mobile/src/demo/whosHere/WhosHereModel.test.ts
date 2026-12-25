import { describe, expect, it } from 'vitest';

import {
  STATE_NAMES,
  type Staffer,
  type WhState,
  NEW_LEAD,
  W,
  WALK_ON,
  WALK_ON_ID,
  at,
  canAddMobile,
  choiceLabel,
  choose,
  closeSheet,
  coverCandidates,
  coverWarnings,
  didntClockIn,
  doorAnswer,
  doorLabel,
  doorProblems,
  firstProblem,
  here,
  jobEnd,
  jobLine,
  leadsOf,
  loseLead,
  mobileAnswer,
  moveChosen,
  moveInStations,
  movesNow,
  notHere,
  numberProblem,
  openCover,
  openDoor,
  openMobile,
  returnTo,
  seed,
  setDoor,
  setMobile,
  showsDoor,
  stationsTonight,
  toastWords,
  undoMove,
  undoable,
  whStateOf,
} from './WhosHereModel.ts';

const names = (list: readonly { name: string }[]) => list.map((p) => p.name);

describe('the lists', () => {
  it('lists who is due by 15 minutes from now, oldest start first, then by name', () => {
    const s = seed('populated');

    expect(names(notHere(s).map((r) => r.p))).toEqual([
      'Joy Okoro',
      'Tope Bello',
      'Yusuf Bello',
      'Amina Yusuf',
      'Ngozi Eze',
    ]);
  });

  it('puts whoever clocked in last at the top of Here', () => {
    expect(names(here(seed('populated'))).slice(0, 2)).toEqual(['Kelechi Nnamdi', 'Tunde Adebayo']);
  });

  it('says a station has nobody here only when nobody here is on it', () => {
    const rows = notHere(seed('populated'));

    expect(rows.find((r) => r.p.name === 'Yusuf Bello')?.nobody).toBe(true);
    expect(rows.find((r) => r.p.name === 'Joy Okoro')?.nobody).toBe(false);
  });

  it('takes someone who clocked out off Here and lists ended shifts as Didn’t clock in', () => {
    const s = seed('didnt_clock_in');

    expect(names(here(s))).not.toContain('Grace Okon');
    expect(names(didntClockIn(s))).toContain('Tope Bello');
  });

  it('shows a station lead only their station, with no Cover', () => {
    const s = seed('station_lead');

    expect(notHere(s).every((r) => r.p.station === 'Section A' && !r.canCover)).toBe(true);
  });

  it('names who is on each station tonight', () => {
    const door = stationsTonight(seed('populated')).find((x) => x.station === 'Door');

    expect(door?.people).toEqual(['Bisi Adeyemi', 'Samuel Okafor']);
  });
});

describe('who may add a mobile number on a row', () => {
  it('is staff.manage on any row without a number', () => {
    const s = seed('row_add_mobile_manage');
    const ngozi = s.list.find((p) => p.name === 'Ngozi Eze');

    expect(ngozi && canAddMobile(s, ngozi)).toBe(true);
  });

  it('is the lead who added a walk-on, on that walk-on only', () => {
    const s = seed('row_add_mobile_walk_on_lead');
    const ngozi = s.list.find((p) => p.name === 'Ngozi Eze');
    const walkOn = s.list.find((p) => p.id === WALK_ON_ID);

    expect(ngozi && canAddMobile(s, ngozi)).toBe(false);
    expect(walkOn && canAddMobile(s, walkOn)).toBe(true);
  });
});

describe('the job’s line', () => {
  it('names the last shift end of that job within 24 hours', () => {
    const s = seed('door_job_shift_end');

    expect(jobLine('Waiter', jobEnd(s, 'Waiter'))).toBe(
      'Waiter shifts end at 01:00. Theirs runs from now until then.',
    );
  });

  it('runs to the event’s end for a job with no shift', () => {
    const s = seed('door_job_no_shift_event_end');

    expect(jobLine('Door', jobEnd(s, 'Door'))).toBe(
      'Door has no shift tonight. Theirs runs from now until the event ends at 02:00.',
    );
  });

  it('runs for 24 hours when the event ends later than that', () => {
    const s = seed('door_job_no_shift_24h');

    expect(jobLine('Door', jobEnd(s, 'Door'))).toBe(
      'Door has no shift tonight. Theirs runs for 24 hours, until 18:05 tomorrow.',
    );
  });
});

describe('Someone’s at the door', () => {
  it('names each missing required field, the first first', () => {
    const s = openDoor(seed('populated'));
    const f = s.sheet?.kind === 'door' ? s.sheet.form : null;
    const p = f == null ? null : doorProblems(s, f, 'United Kingdom');

    expect(p).toEqual({
      name: W.nameBlank,
      number: null,
      job: W.jobBlank,
      station: W.whereBlank,
    });
    expect(p && firstProblem(p)).toBe('name');
  });

  it('asks a station lead no station', () => {
    const s = openDoor(seed('station_lead'));
    const f = s.sheet?.kind === 'door' ? s.sheet.form : null;

    expect(f && doorProblems(s, f, 'United Kingdom').station).toBeNull();
  });

  it('checks a typed number with sc-62’s rule and lets a blank one through', () => {
    expect(numberProblem('', 'GB', 'United Kingdom', false)).toBeNull();
    expect(numberProblem('7700 9001', 'GB', 'United Kingdom', false)).toBe(
      'That number looks too short for United Kingdom. Check it and try again.',
    );
    expect(numberProblem('7700 900144 99', 'GB', 'United Kingdom', false)).toBe(
      'That number looks too long for United Kingdom. Check it and try again.',
    );
    expect(numberProblem('', 'GB', 'United Kingdom', true)).toBe(W.mobileBlank);
  });

  it('labels the button by the number as typed', () => {
    const s = seed('door_number');
    const f = s.sheet?.kind === 'door' ? s.sheet.form : null;

    expect(f && doorLabel(s, f)).toBe('Add and copy the link');
    expect(f && doorLabel({ ...s, epic36: true }, f)).toBe('Add and text the link');
    expect(f && doorLabel(s, { ...f, number: '' })).toBe('Add');
  });

  it('adds someone with no number to Not here yet, with no link', () => {
    const s = setDoor(openDoor(seed('populated')), {
      name: 'Ada Obi',
      job: 'Door',
      station: 'Door',
    });
    const next = doorAnswer(s, '+44');

    expect(next.sheet).toMatchObject({ kind: 'noLink' });
    expect(names(notHere(next).map((r) => r.p))).toContain('Ada Obi');
  });

  it('copies the link for someone added with a number', () => {
    const s = doorAnswer(seed('door_number'), '+44');

    expect(s.sheet).toMatchObject({ kind: 'hasLink', via: 'copy' });
  });

  it('keeps what was typed and offers Close once the event has ended', () => {
    const ended = doorAnswer({ ...seed('door_number'), ended: true }, '+44');

    expect(ended.sheet).toMatchObject({ kind: 'door', form: { refused: true, name: WALK_ON } });
    expect(showsDoor(ended)).toBe(true);
    expect(showsDoor(closeSheet(ended))).toBe(false);
  });

  it('leaves Someone’s at the door out when nothing loaded', () => {
    expect(showsDoor(seed('stale'))).toBe(true);
    expect(showsDoor(seed('unreachable'))).toBe(false);
  });

  it('fails once with sc-3906’s line, then adds', () => {
    const s = { ...seed('door_number'), failNext: true };
    const failed = doorAnswer(s, '+44');

    expect(failed.sheet).toMatchObject({ kind: 'door', form: { failed: true } });
    expect(doorAnswer(failed, '+44').sheet).toMatchObject({ kind: 'hasLink' });
  });
});

describe('Add a mobile number', () => {
  it('keeps the sheet and the number when saving fails, then saves', () => {
    const s = { ...setMobile(seed('add_mobile'), { number: '7700 900144' }), failNext: true };
    const failed = mobileAnswer(s, '+44');

    expect(failed.sheet).toMatchObject({
      kind: 'mobile',
      form: { failed: true, number: '7700 900144' },
    });
    expect(failed.list.find((p) => p.id === WALK_ON_ID)?.phone).toBe('');
    expect(mobileAnswer(failed, '+44').sheet).toMatchObject({ kind: 'hasLink' });
  });

  it('writes the number to that person only, and Call takes the pill’s place', () => {
    const start = seed('row_add_mobile_walk_on_lead');
    const s = setMobile(openMobile(start, WALK_ON_ID, true), { number: '7700 900144' });
    const next = closeSheet(mobileAnswer(s, '+44'));

    expect(next.list.find((p) => p.id === WALK_ON_ID)?.phone).toBe('+44 7700 900144');
    expect(next.opener).toBe(`call|${WALK_ON_ID}`);
  });
});

describe('Cover', () => {
  it('lists people here who are not on that station, by name', () => {
    const s = seed('populated');

    expect(names(coverCandidates(s, 'Section B'))[0]).toBe('Bisi Adeyemi');
  });

  it('moves nobody until someone is chosen', () => {
    const s = moveChosen(openCover(seed('populated'), 4));

    expect(s.sheet).toMatchObject({ kind: 'cover', tried: true });
  });

  it('moves the chosen person, marks the row covered and says who is where', () => {
    const s = moveChosen(choose(openCover(seed('populated'), 4), 5));

    expect(notHere(s).find((r) => r.p.id === 4)?.coveredBy).toEqual(['Grace Okon']);
    expect(toastWords(s)).toBe(
      'Grace Okon is on Section B. Nobody on Section A. Grace Okon left Section A, so it has no lead now.',
    );
  });

  it('says nothing of a lead when the person moved leads nothing', () => {
    const s = seed('covered');

    expect(notHere(s).find((r) => r.p.id === 4)?.coveredBy).toEqual(['Samuel Okafor']);
    expect(W.coveredBy(['Samuel Okafor'])).toBe('Covered by Samuel Okafor');
    expect(toastWords(s)).toBe('Samuel Okafor is on Section B. Bisi Adeyemi is on Door.');
  });
});

describe('Cover and a station’s lead (sc-102659)', () => {
  const warns = (id: number) => {
    const s = seed('cover_lead');
    return coverWarnings(s, s.list.find((p) => p.id === id) as Staffer);
  };

  it('reads the lead line, then Leaves, on a lead who is alone on their station', () => {
    expect(warns(5)).toEqual([
      'Leads Section A. If they move, it has no lead.',
      'Leaves Section A with nobody here',
    ]);
  });

  it('reads the lead line alone on a lead with others on their station', () => {
    expect(warns(2)).toEqual(['Leads Door. If they move, it has no lead.']);
  });

  it('gives the floor lead and someone who leads nothing no lead line', () => {
    expect(warns(1)).toEqual(['Leaves Floor lead with nobody here']);
    expect(warns(12)).toEqual([]);
  });

  it('reads the two warnings as two sentences, each with its own full stop', () => {
    expect(choiceLabel('Grace Okon', 'On Section A', warns(5))).toBe(
      'Grace Okon, On Section A. Leads Section A. If they move, it has no lead. Leaves Section A with nobody here.',
    );
  });

  it('ends the lead and makes nobody else lead the old station', () => {
    const s = moveChosen(choose(openCover(seed('populated'), 4), 5));

    expect(leadsOf(s, 5)).toBeNull();
    expect(s.leads['Section A']).toBeUndefined();
    expect(s.leads.Door).toBe(2);
  });
});

describe('a row covered more than once (sc-102659)', () => {
  it('names everyone covering it, in move order', () => {
    const s = seed('covered_twice');
    const row = notHere(s).find((r) => r.p.id === 4);

    expect(row?.coveredBy).toEqual(['Grace Okon', 'Oluwaseun Adebayo-Williamson Okonkwo']);
    expect(W.coveredBy(row?.coveredBy ?? [])).toBe(
      'Covered by Grace Okon and Oluwaseun Adebayo-Williamson Okonkwo',
    );
    expect(W.coveredBy(['Grace Okon', 'Samuel Okafor', 'Joy Okoro'])).toBe(
      'Covered by Grace Okon, Samuel Okafor and Joy Okoro',
    );
    expect(toastWords(s)).toBe(
      'Oluwaseun Adebayo-Williamson Okonkwo is on Section B. Kelechi Nnamdi is on Pass.',
    );
  });

  it('appends a second Cover after the first', () => {
    const once = moveChosen(choose(openCover(seed('populated'), 4), 5));
    const twice = moveChosen(choose(openCover(once, 4), 12));

    expect(notHere(twice).find((r) => r.p.id === 4)?.coveredBy).toEqual([
      'Grace Okon',
      'Samuel Okafor',
    ]);
    expect(toastWords(twice)).toBe('Samuel Okafor is on Section B. Bisi Adeyemi is on Door.');
  });

  it('drops a coverer moved off the station, and reads as before any cover with nobody left', () => {
    const s = seed('covered_dropped');

    expect(notHere(s).find((r) => r.p.id === 4)?.coveredBy).toEqual([
      'Oluwaseun Adebayo-Williamson Okonkwo',
    ]);
    const none = moveInStations(s, 16, 'Bar');
    const row = notHere(none).find((r) => r.p.id === 4);
    expect(row?.coveredBy).toEqual([]);
    expect(row?.nobody).toBe(true);
  });
});

describe('the lead who stops leading (sc-102659)', () => {
  it('goes back to Your night with no Who’s here, by a Cover or in Stations', () => {
    expect(loseLead(seed('lost_lead_return'), 'moved').lostRead).toBe('moved');
    expect(returnTo('moved')).toBe('/demo/my-night?state=lead_moved');
    expect(returnTo('ended')).toBe('/demo/my-night?state=lead_ended');
  });

  it('gives Section A the lead picked in Stations, and takes nobody off it', () => {
    const s = loseLead(seed('lost_lead_return'), 'ended');

    expect(s.lostRead).toBe('ended');
    expect(s.leads['Section A']).toBe(NEW_LEAD);
    expect(s.list.find((p) => p.id === 5)?.station).toBe('Section A');
  });

  it('goes back at once when a press in the open sheet is refused', () => {
    const s = seed('lost_lead_sheet_open');

    expect(s.sheet?.kind).toBe('door');
    expect(doorAnswer(s, '+44').away).toBe(true);
  });
});

describe('a Cover that fails', () => {
  it('keeps the sheet and the choice when the move fails, then moves', () => {
    const chosen = choose(openCover(seed('populated'), 4), 5);
    const failed = moveChosen({ ...chosen, failNext: true });

    expect(failed.sheet).toMatchObject({ kind: 'cover', chosen: 5, failed: true });
    expect(failed.list.find((p) => p.id === 5)?.station).toBe('Section A');
    expect(W.coverFailed('Grace Okon')).toBe(
      'Nothing was changed. Grace Okon was not moved. Try again.',
    );
    expect(moveChosen(failed).sheet).toBeNull();
  });
});

describe('Cover with the connection lost', () => {
  it('moves nobody and keeps nothing to send, and moves once when the connection is back', () => {
    const lost = choose(openCover(seed('stale'), 4), 5);
    const back = moveChosen({ ...lost, system: 'live' });

    expect([movesNow(lost), movesNow(seed('populated'))]).toEqual([false, true]);
    expect(moveChosen(lost)).toBe(lost);
    expect([lost.toast, lost.sheet?.kind]).toEqual([null, 'cover']);
    expect([back.sheet, back.toast?.kind]).toEqual([null, 'moved']);
  });
});

describe('Undo after Cover', () => {
  const placed = (s: WhState) => s.list.map((p) => [p.id, p.station, p.movedFrom]);
  const covers = (s: WhState) => notHere(s).map((r) => [r.p.id, r.coveredBy]);

  it('puts the person and the lead back, drops the row’s cover and says so', () => {
    const start = seed('populated');
    const moved = moveChosen(choose(openCover(start, 4), 5));
    const { next, said } = undoMove(moved);

    expect(said).toBe('Undone. Grace Okon is back on Section A.');
    expect(placed(next)).toEqual(placed(start));
    expect(next.leads).toEqual(start.leads);
    expect(notHere(next).find((r) => r.p.id === 4)).toMatchObject({ coveredBy: [], nobody: true });
    expect([next.toast, toastWords(next)]).toEqual([null, '']);
  });

  it('puts somebody covered twice back on the station before, not the first', () => {
    const once = moveChosen(choose(openCover(seed('populated'), 4), 12));
    const twice = moveChosen(choose(openCover(once, 7), 12));

    const { next } = undoMove(twice);

    expect(covers(once)).toContainEqual([4, ['Samuel Okafor']]);
    expect(covers(twice)).toContainEqual([7, ['Samuel Okafor']]);
    expect(placed(next)).toEqual(placed(once));
    expect(covers(next)).toEqual(covers(once));
  });

  it('says when they go back to no station', () => {
    const start = seed('populated');
    const list = start.list.map((p) => (p.id === 12 ? { ...p, station: '' } : p));
    const moved = moveChosen(choose(openCover({ ...start, list }, 4), 12));

    expect(undoMove(moved).said).toBe('Undone. Samuel Okafor is not assigned to any station.');
  });

  it('lets a newer move or a new lead stand', () => {
    const cases = [
      [
        'cover_undo_moved',
        'Not undone. Samuel Okafor was moved again, so the latest move stands.',
        'Samuel Okafor is on Section B. Bisi Adeyemi is on Door.',
      ],
      [
        'cover_undo_new_lead',
        'Not undone. The previous station has a new lead, so the move stands.',
        'Grace Okon is on Section B. Nobody on Section A. Grace Okon left Section A, so it has no lead now.',
      ],
    ] as const;

    for (const [state, refused, before] of cases) {
      const s = seed(state);
      const { next, said } = undoMove(s);

      expect([toastWords(s), toastWords(next), said]).toEqual([before, refused, null]);
      expect([next.list, next.leads]).toEqual([s.list, s.leads]);
      expect(undoable(next)).toBeNull();
    }
  });

  it('is offered after a move alone, and only over a connection', () => {
    const lost: WhState = { ...seed('covered'), system: 'stale' };

    expect(undoable(seed('covered'))).toMatchObject({ id: 12, from: 'Door' });
    expect(undoable(seed('clocked_in'))).toBeNull();
    expect(undoable(lost)).toBeNull();
    expect(undoMove(lost)).toEqual({ next: lost, said: null });
  });
});

describe('the empty states', () => {
  it('empties Not here yet once everyone due has clocked in, and keeps Here', () => {
    const s = seed('not_here_empty');

    expect(notHere(s)).toEqual([]);
    expect(here(s).length).toBeGreaterThan(0);
  });

  it('empties Here when nobody has clocked in', () => {
    const s = seed('here_empty');

    expect(here(s)).toEqual([]);
    expect(notHere(s).length).toBeGreaterThan(0);
  });

  it('has nobody to move when everyone here is on that station', () => {
    const s = seed('cover_nobody_to_move');

    expect(coverCandidates(s, 'Section A')).toEqual([]);
    expect(names(here(s))).toEqual(['Grace Okon']);
  });
});

describe('the states', () => {
  it('opens every state by name, and an unknown one as populated', () => {
    for (const k of STATE_NAMES) expect(whStateOf(k)).toBe(k);
    expect(whStateOf('nope')).toBe('populated');
  });

  it('says who clocked in, as the status line does', () => {
    expect(toastWords(seed('clocked_in'))).toBe('Amina Yusuf clocked in at 18:06.');
  });

  it('times the sample event at 18:05', () => {
    expect(seed('populated').clock).toBe(at(18, 5));
  });
});
