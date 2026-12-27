import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { W } from '../whosHere/WhosHereModel.ts';
import { coverChanges, coverPanelOf, moveWords, stationCount } from './overviewStagesPanel.ts';
import {
  type Staffer,
  cover,
  dayNeeds,
  staffFacts,
  staffHere,
  staffNames,
  undoCover,
  vacancies,
} from './overviewStagesRules.ts';
import { BARS, COVERING, MANAGER, SAMPLES, TOLD } from './overviewStagesSample.ts';

const { staff: ROSTER, now: NOW, event } = TOLD.day;
const ZONE = event.timeZone;
const HOT = 'Hot kitchen';
const FACTS = { unseated: 2, coming: 118, waiting: 0 };

function moved(staff: readonly Staffer[], id: string, station: string) {
  const answer = cover(staff, id, station, NOW);
  if (answer == null) throw new Error(`${id} could not be moved to ${station}.`);

  return answer;
}

function rows(staff: readonly Staffer[]) {
  return dayNeeds({ ...FACTS, ...staffFacts(staff, NOW) }, MANAGER, ZONE).rows;
}

function stations(staff: readonly Staffer[]): string[] {
  return vacancies(staff, NOW).map((one) => one.station);
}

function with_(staff: readonly Staffer[], id: string, change: Partial<Staffer>): Staffer[] {
  return staff.map((one) => (one.id === id ? { ...one, ...change } : one));
}

describe('a station that a Cover move leaves with nobody', () => {
  const lead = moved(ROSTER, 'bisi', 'Bar');

  it('starts with Bar waiting on its bartender and Hot kitchen staffed by its lead alone', () => {
    expect(vacancies(ROSTER, NOW)).toEqual([
      {
        station: 'Bar',
        due: { id: 'ngozi', name: 'Ngozi Eze', heard: 'Ngozi Eze', late: 72 },
        moved: null,
      },
    ]);
    expect(stationCount(ROSTER, HOT, NOW)).toEqual({ here: 1, due: 1 });
    expect(ROSTER.find((one) => one.id === 'bisi')?.leads).toBe(HOT);
  });

  it('keeps the station left as the one with nobody, though nobody else is due on it', () => {
    expect(vacancies(lead.staff, NOW)).toEqual([
      {
        station: HOT,
        due: null,
        moved: { name: 'Bisi Okon', heard: 'Bisi Okon', to: 'Bar', at: NOW, noLead: true },
      },
    ]);
    expect(stationCount(lead.staff, HOT, NOW)).toEqual({ here: 0, due: 1 });
    expect(stationCount(lead.staff, 'Bar', NOW)).toEqual({ here: 1, due: 1 });
  });

  it('says on the overview who was moved off it and when, that it has no lead, and offers Cover', () => {
    const [first, ...rest] = rows(lead.staff);

    expect(first).toEqual({
      key: 'stations',
      tone: 'ruby',
      mark: 'nobody',
      title: W.nobodyOn(HOT),
      line: 'Bisi Okon was moved to Bar at 18:12',
      warn: 'No lead',
      heard:
        'Nobody on Hot kitchen. Bisi Okon was moved to Bar at 18:12. This station has no lead.',
      to: 'station',
      cover: HOT,
    });
    expect(rest.map((row) => row.title)).toEqual([
      '2 not here yet',
      '2 without a seat',
      'Kunle Ajayi didn’t clock in',
    ]);
    expect(rest[0]?.line).toBe('Ngozi Eze and Tariq Hassan');
    expect(rows(lead.staff)).toHaveLength(rows(ROSTER).length);
    expect(staffHere(lead.staff)).toBe(staffHere(ROSTER));
  });

  it('gives the move its time in the event’s own time', () => {
    const late = cover(ROSTER, 'bisi', 'Bar', '2026-11-05T23:40:00Z');
    const [row] =
      late == null
        ? []
        : dayNeeds({ ...FACTS, ...staffFacts(late.staff, NOW) }, MANAGER, 'Asia/Tokyo').rows;

    expect(row?.line).toBe('Bisi Okon was moved to Bar at 08:40');
  });

  it('puts it right when the move is undone, with the lead back', () => {
    const back = undoCover(lead.staff, lead.move);

    expect(back.refused).toBeNull();
    expect(vacancies(back.staff, NOW)).toEqual(vacancies(ROSTER, NOW));
    expect(back.staff.find((one) => one.id === 'bisi')).toMatchObject({
      station: HOT,
      leads: HOT,
      movedOff: [],
    });
  });

  it('leaves it where an Undo is refused', () => {
    const again = BARS.dayVacatedStale?.since ?? [];
    const refused = undoCover(again, lead.move);

    expect(refused).toEqual({ staff: again, refused: 'movedAgain' });
    expect(stations(refused.staff)).toEqual([HOT, 'Bar']);
    expect(rows(refused.staff)[0]).toEqual({
      key: 'stations',
      tone: 'ruby',
      mark: 'nobody',
      title: 'Nobody on 2 stations',
      line: 'Hot kitchen and Bar',
      heard: 'Nobody on 2 stations: Hot kitchen and Bar.',
      to: 'stations',
    });
    expect(rows(refused.staff)).toHaveLength(rows(ROSTER).length);
  });

  it('clears once somebody here is on it, and comes back if that move is undone', () => {
    const filled = moved(lead.staff, 'ifeoma', HOT);

    expect(stations(filled.staff)).toEqual([]);
    expect(rows(filled.staff).map((row) => row.key)).toEqual(['notHere', 'unseated', 'missed']);
    expect(stations(undoCover(filled.staff, filled.move).staff)).toEqual([HOT]);
  });

  it('clears when somebody due on it checks in, and counts it once while they are away', () => {
    const cook = { ...lead.staff[0], id: 'cook', name: 'Amaka Obi', station: HOT } as Staffer;
    const due = [...lead.staff, cook];

    expect(vacancies(due, NOW)).toHaveLength(1);
    expect(vacancies(due, NOW)[0]).toMatchObject({
      station: HOT,
      due: { id: 'cook' },
      moved: { name: 'Bisi Okon' },
    });
    expect(rows(due)[1]?.title).toBe('3 not here yet');
    expect(stations(with_(due, 'cook', { here: true }))).toEqual([]);
  });

  it('gives nothing to a station nobody is due on that no move emptied', () => {
    const one = moved(ROSTER, 'sade', 'Bar');
    const gone = with_(one.staff, 'wale', { here: false, left: true });

    expect(stations(one.staff)).toEqual([]);
    expect(stationCount(one.staff, 'Main hall', NOW)).toEqual({ here: 1, due: 2 });
    expect(stations(gone)).toEqual([]);
    expect(stations(with_(ROSTER, 'chidi', { station: null }))).toEqual(['Bar']);
  });

  it('counts each station once and names the latest move off it, still without its lead', () => {
    const filled = moved(lead.staff, 'ifeoma', HOT);
    const emptied = moved(filled.staff, 'ifeoma', 'Garden room');

    expect(vacancies(emptied.staff, NOW)).toEqual([
      {
        station: HOT,
        due: null,
        moved: {
          name: 'Ifeoma Nduka',
          heard: 'Ifeoma Nduka',
          to: 'Garden room',
          at: NOW,
          noLead: true,
        },
      },
    ]);
    expect(stationCount(filled.staff, HOT, NOW)).toEqual({ here: 1, due: 1 });
    expect(stationCount(emptied.staff, HOT, NOW)).toEqual({ here: 0, due: 1 });
  });

  it('leaves no second place behind somebody who stood in and moved on', () => {
    const onBar = moved(ROSTER, 'ifeoma', 'Bar');
    const offBar = moved(onBar.staff, 'ifeoma', 'Garden room');
    const short = TOLD.daySameName.staff;
    const helped = moved(short, 'ifeoma', 'Main hall');
    const helpedOff = moved(helped.staff, 'ifeoma', 'Bar');

    expect(stationCount(onBar.staff, 'Bar', NOW)).toEqual({ here: 1, due: 1 });
    expect(stationCount(offBar.staff, 'Bar', NOW)).toEqual({ here: 0, due: 1 });
    expect(stationCount(with_(offBar.staff, 'ngozi', { here: true }), 'Bar', NOW)).toEqual({
      here: 1,
      due: 1,
    });
    expect(stationCount(with_(offBar.staff, 'ngozi', { left: true }), 'Bar', NOW)).toEqual({
      here: 0,
      due: 1,
    });
    expect(stationCount(helped.staff, 'Main hall', NOW)).toEqual({ here: 3, due: 3 });
    expect(stationCount(helpedOff.staff, 'Main hall', NOW)).toEqual({ here: 2, due: 3 });
  });

  it('opens one place on a station emptied by two moves, filled by one person', () => {
    const one = moved(ROSTER, 'sade', 'Bar');
    const two = moved(one.staff, 'wale', 'Garden room');
    const filled = moved(two.staff, 'ifeoma', 'Main hall');

    expect(stationCount(one.staff, 'Main hall', NOW)).toEqual({ here: 1, due: 2 });
    expect(stationCount(two.staff, 'Main hall', NOW)).toEqual({ here: 0, due: 1 });
    expect(stationCount(filled.staff, 'Main hall', NOW)).toEqual({ here: 1, due: 1 });
    expect(stationCount(undoCover(two.staff, two.move).staff, 'Main hall', NOW)).toEqual({
      here: 1,
      due: 2,
    });
  });

  it('counts somebody put back by Undo as on their own station, not as standing in', () => {
    const short = TOLD.daySameName.staff;
    const away = moved(short, 'wale', 'Bar');

    expect(stationCount(short, 'Main hall', NOW)).toEqual({ here: 2, due: 3 });
    expect(stationCount(undoCover(away.staff, away.move).staff, 'Main hall', NOW)).toEqual({
      here: 2,
      due: 3,
    });
  });

  it('is one kind in Needs you however many stations there are', () => {
    const two = moved(moved(ROSTER, 'bisi', 'Main hall').staff, 'chidi', 'Main hall');

    expect(stations(two.staff)).toEqual(['Garden room', HOT, 'Bar']);
    expect(rows(two.staff).filter((row) => row.key === 'stations')).toHaveLength(1);
    expect(rows(two.staff)[0]).toMatchObject({
      title: 'Nobody on 3 stations',
      line: 'Garden room, Hot kitchen and Bar',
      to: 'stations',
    });
    expect(rows(two.staff)).toHaveLength(rows(ROSTER).length);
  });

  it('opens Cover on the station left, naming the move, with everyone here to choose from', () => {
    const panel = coverPanelOf(lead.staff, HOT, NOW, ZONE);

    expect([panel?.title, panel?.line]).toEqual([
      W.cover(HOT),
      'Bisi Okon was moved to Bar at 18:12',
    ]);
    expect(panel?.candidates.find((one) => one.id === 'bisi')).toMatchObject({
      line: 'Bar · 1 of 1 here',
      warnings: [W.leaves('Bar')],
    });
    expect(coverPanelOf(lead.staff, 'Bar', NOW, ZONE)?.station).toBe('Bar');
    expect(coverPanelOf(ROSTER, 'Pastry', NOW, ZONE)).toBeNull();
  });

  it('says before the move what it does to both stations, with the only lead chosen', () => {
    expect(COVERING.dayCoverLead).toEqual({ station: 'Bar', chosen: 'bisi' });
    expect(
      coverChanges(ROSTER, 'Bar', 'bisi', NOW).map((one) => [
        one.station,
        one.before,
        one.after,
        one.was,
        one.becomes,
      ]),
    ).toEqual([
      ['Bar', '0 of 1', '1 of 1 here', 'Unstaffed', 'Fully staffed'],
      [HOT, '1 of 1', '0 of 1 here', 'Fully staffed', 'Unstaffed, no lead'],
    ]);
    expect(moveWords(ROSTER, 'Bar', 'bisi')).toBe('Move Bisi Okon to Bar');
  });

  it('opens its states as the boards have them', () => {
    expect(SAMPLES.dayVacated.needs.rows[0]?.title).toBe('Nobody on Hot kitchen');
    expect(SAMPLES.dayVacated.needs.count).toBe(SAMPLES.day.needs.count);
    expect(SAMPLES.dayVacated.figures[1]).toEqual(SAMPLES.day.figures[1]);
    expect(BARS.dayVacated).toEqual({
      words: 'Bisi Okon is on Bar.',
      move: lead.move,
      since: null,
    });
    expect(SAMPLES.dayCoverLead.needs).toEqual(SAMPLES.day.needs);
  });
});

describe('two people on a roster with one name', () => {
  const [first] = ROSTER;
  if (first == null) throw new Error('The roster is empty.');
  const person = (id: string, name: string, job: string, station: string | null): Staffer => ({
    ...first,
    id,
    name,
    job,
    station,
    here: true,
  });
  const seen = (staff: readonly Staffer[]) =>
    [...staffNames(staff).values()].map((one) => one.seen);
  const heard = (staff: readonly Staffer[]) =>
    [...staffNames(staff).values()].map((one) => one.heard);

  it('leaves a name nobody shares as it is', () => {
    expect(seen(ROSTER)).toEqual(ROSTER.map((one) => one.name));
    expect(heard(ROSTER)).toEqual(ROSTER.map((one) => one.name));
  });

  it('adds the job where the name is shared, in brackets in sight and after a comma aloud', () => {
    const two = [
      person('a', 'Ngozi Eze', 'Bartender', 'Bar'),
      person('b', 'Ngozi Eze', 'Waiter', 'Bar'),
    ];

    expect(seen(two)).toEqual(['Ngozi Eze (Bartender)', 'Ngozi Eze (Waiter)']);
    expect(heard(two)).toEqual(['Ngozi Eze, Bartender', 'Ngozi Eze, Waiter']);
  });

  it('adds the station where the job is shared too and the station tells them apart', () => {
    const two = [
      person('a', 'Wale Akande', 'Waiter', 'Main hall'),
      person('b', 'Wale Akande', 'Waiter', 'Garden room'),
      person('c', 'Wale Akande', 'Cook', 'Main hall'),
    ];

    expect(seen(two)).toEqual([
      'Wale Akande (Waiter, Main hall)',
      'Wale Akande (Waiter, Garden room)',
      'Wale Akande (Cook)',
    ]);
    expect(heard(two)[1]).toBe('Wale Akande, Waiter, Garden room');
  });

  it('numbers a person with no job among everybody of the name, and leaves the missing detail out', () => {
    const none = [person('a', 'Ngozi Eze', '', 'Bar'), person('b', 'Ngozi Eze', '', null)];
    const one = [person('a', 'Ngozi Eze', '', 'Bar'), person('b', 'Ngozi Eze', 'Bartender', 'Bar')];

    expect(seen(none)).toEqual(['Ngozi Eze (person 1 of 2)', 'Ngozi Eze (person 2 of 2)']);
    expect(heard(none)[0]).toBe('Ngozi Eze, person 1 of 2');
    expect(seen(one)).toEqual(['Ngozi Eze (person 1 of 2)', 'Ngozi Eze (Bartender)']);
  });

  it('numbers them in roster order where the station is shared or missing', () => {
    const same = [
      person('a', 'Wale Akande', 'Waiter', 'Main hall'),
      person('x', 'Sade Bankole', 'Waiter', 'Main hall'),
      person('b', 'Wale Akande', 'Waiter', 'Main hall'),
      person('c', 'Wale Akande', 'Waiter', null),
      person('d', 'Wale Akande', 'Waiter', 'Bar'),
    ];

    expect(seen(same)).toEqual([
      'Wale Akande (Waiter, person 1 of 4)',
      'Sade Bankole',
      'Wale Akande (Waiter, person 2 of 4)',
      'Wale Akande (Waiter, person 3 of 4)',
      'Wale Akande (Waiter, Bar)',
    ]);
    expect(heard(same)[0]).toBe('Wale Akande, Waiter, person 1 of 4');
    expect(seen(TOLD.daySameAll.staff).filter((one) => one.startsWith('Wale'))).toEqual([
      'Wale Akande (Waiter, person 1 of 2)',
      'Wale Akande (Waiter, person 2 of 2)',
    ]);
  });

  it('names each of the two wherever the overview names them, and still counts the other', () => {
    const [station, away] = SAMPLES.daySameName.needs.rows;

    expect(station).toMatchObject({
      title: 'Nobody on Bar',
      line: 'Ngozi Eze (Bartender) · 1 h 12 min late',
      parts: ['Ngozi Eze (Bartender)', '1 h 12 min late'],
      heard: 'Nobody on Bar. Ngozi Eze, Bartender, is 1 hour 12 minutes late.',
    });
    expect(away).toMatchObject({
      title: '2 not here yet',
      line: 'Ngozi Eze (Waiter) and Tariq Hassan',
      heard: '2 not here yet: Ngozi Eze, Waiter, and Tariq Hassan.',
    });
    expect(coverPanelOf(TOLD.daySameName.staff, 'Bar', NOW, ZONE)?.line).toBe(
      'Ngozi Eze (Bartender) · 17:00 to 23:30',
    );
  });

  it('names the one left when the other of the name is the only one away, and a missed shift', () => {
    const one = with_(TOLD.daySameName.staff, 'tariq', { here: true });
    const missed = with_(with_(ROSTER, 'tariq', { name: 'Kunle Ajayi' }), 'ngozi', { here: true });

    expect(rows(one)[1]).toMatchObject({
      title: 'Ngozi Eze (Waiter) not here yet',
      heard: 'Ngozi Eze, Waiter, is not here yet, 12 minutes late.',
    });
    expect(rows(missed).at(-1)).toMatchObject({
      title: 'Kunle Ajayi (Kitchen porter, person 2 of 2) didn’t clock in',
      parts: ['Kitchen porter', '10:00 to 14:00'],
      heard:
        'Kunle Ajayi, Kitchen porter, person 2 of 2, didn’t clock in. Kitchen porter · 10:00 to 14:00.',
    });
  });

  it('names the one moved in Cover’s button and in the message with Undo, and moves only them', () => {
    const roster = TOLD.daySameAll.staff;
    const answer = moved(roster, 'wale-hall', 'Bar');
    const screen = readFileSync(join(import.meta.dirname, 'StageCovering.tsx'), 'utf8');

    expect(moveWords(roster, 'Bar', 'wale-hall')).toBe(
      'Move Wale Akande (Waiter, person 2 of 2) to Bar',
    );
    expect(
      answer.staff.filter((one) => one.name === 'Wale Akande').map((one) => one.station),
    ).toEqual(['Main hall', 'Bar']);
    expect(undoCover(answer.staff, answer.move).staff.map((one) => one.station)).toEqual(
      roster.map((one) => one.station),
    );
    expect(screen).toContain('words: coveredWords(name.seen, station),');
    expect(screen).toContain('heard: coveredWords(name.heard, station),');
    expect(screen).toContain('say(undoneWords(name.heard, move.from));');
    expect(screen).toContain('words: refusedWords(answer.refused, name.seen),');
  });

  it('gives every line of who and a fact as its two parts, so the dot is never at a line’s end', () => {
    for (const sample of Object.values(SAMPLES).filter((one) => one.stage === 'day'))
      for (const row of sample.needs.rows) {
        if (row.parts != null) expect(row.parts.join(' · ')).toBe(row.line);
        else expect(row.line ?? '').not.toContain(' · ');
      }
  });
});
