import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { roomAsLeft } from '../overviewStages/overviewStagesVisit.ts';
import {
  type FireState,
  NO_NEXT_COURSE,
  OFFLINE_LINE,
  choiceLine,
  closeFire,
  courseOffer,
  fireLabel,
  isFired,
  outOfDemo,
  pickCourse,
  pickScope,
  pressFire,
  scopeLine,
  tableLine,
} from './ServiceFireModel.ts';
import { NO_FIRING, NO_START, fireApplied, fireOpened, roomFire } from './ServiceRoomFire.ts';
import { ROOM_STATES, type Room, roomSeed, stateWord, tableOf } from './ServiceRoomModel.ts';

const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
const run = en.service.run;
const counted = (words: string, count: number) => words.replace('{{count, number}}', `${count}`);

function sheet(r: Room): FireState {
  const s = roomFire(r);
  if (s?.fire == null) throw new Error('The Fire sheet is not open.');

  return s;
}

function lines(r: Room) {
  const s = sheet(r);
  const { fire } = s;
  if (fire == null) throw new Error('The Fire sheet is not open.');

  return {
    courses: s.meal.courses.map((name, i) => `${name}: ${courseOffer(s, i)}`),
    stays: choiceLine(s, fire),
    scopes: ['all', ...s.meal.sections].map((scope) => scopeLine(s, fire.course, scope)),
    button: fireLabel(s, fire),
    toFire: s.tables.filter((t) => t.fired[fire.course] == null).map((t) => t.name),
  };
}

describe('Fire in the event overview’s dinner room (sc-190512)', () => {
  const dinner = roomSeed('weddingDinner');
  const open = fireOpened(dinner);
  const fired = fireApplied(open, pressFire(sheet(open)));

  it('opens sc-4009’s sheet on the room’s own course and All tables, with one table left', () => {
    expect(open.fire).toEqual({ course: 1, scope: 'all', ticked: [], error: false });
    expect(lines(open)).toEqual({
      courses: [
        `Starter: ${run.offerEarlierNone}`,
        `Main course: ${counted(run.offerNow_one, 1)}`,
        `Dessert: ${run.offerLater}`,
      ],
      stays: run.choiceCurrent.replace('{{course}}', 'main course'),
      scopes: [
        counted(run.scopeCount_one, 1),
        run.scopeNone,
        run.scopeNone,
        counted(run.scopeCount_one, 1),
        run.scopeNone,
      ],
      button: counted(run.fireAt_one, 1).replace('{{course}}', 'main course'),
      toFire: ['Table 14'],
    });
    expect(lines(open).button).toBe('Fire main course at 1 table');
    expect(open.tables).toBe(dinner.tables);
  });

  it('names each table under Choose tables: the fired ones with their time, Table 14 to tick', () => {
    const s = sheet(fireApplied(open, pickScope(sheet(open), 'choose')));
    const said = Object.fromEntries(s.tables.map((t) => [t.name, tableLine(t, 1)]));

    expect(said['Table 14']).toBe(counted(run.tableSeated_other, 8));
    expect(
      new Set(
        Object.entries(said)
          .filter(([name]) => name !== 'Table 14')
          .map(([, l]) => l),
      ),
    ).toEqual(new Set([run.tableFired.replace('{{time}}', '21:09')]));
  });

  it('names no earlier course on a table the sheet calls fired', () => {
    const s = sheet(open);
    const calledFired = dinner.tables.filter((t) =>
      s.tables.some((one) => one.name === `Table ${t.n}` && isFired(one, s.current)),
    );

    expect(calledFired).toHaveLength(13);
    expect(calledFired.filter((t) => t.earlier != null).map((t) => t.n)).toEqual([]);
  });

  it('fires Table 14 alone, says so in the app’s words, and leaves nothing more to fire', () => {
    expect(fired.fire).toBeNull();
    expect(fired.fired).toEqual(['Main course fired at 1 table.']);
    expect(fired.say).toBe(counted(run.fired_one, 1).replace('{{course}}', 'Main course'));
    expect(fired.tables.filter((t) => t.has.notFired === true)).toEqual([]);
    expect(fired.tables.filter((t) => t.firedAt != null).map((t) => [t.n, t.firedAt])).toEqual([
      [14, '21:20'],
    ]);
    const table = tableOf(fired, 14);
    expect(table == null ? '' : stateWord(table)).toBe('Waiting on the kitchen');
    expect(table?.seats.map((seat) => seat.state)).toEqual([
      ...Array.from({ length: 6 }, () => 'Waiting on the kitchen'),
      'Not here yet',
      'Not here yet',
    ]);
    for (const t of dinner.tables.filter((one) => one.n !== 14))
      expect(tableOf(fired, t.n)).toBe(t);

    const again = fireOpened(fired);
    expect(lines(again)).toMatchObject({
      scopes: Array.from({ length: 5 }, () => run.scopeNone),
      button: run.fireAt_zero.replace('{{course}}', 'main course'),
      toFire: [],
    });
    expect(again.fired).toEqual([]);
    const nothing = fireApplied(again, pressFire(sheet(again)));
    expect(nothing.fired).toEqual([
      run.nothingChanged.replace('{{course}}', 'Main course').replace('{{scope}}', run.scopeAll),
    ]);
    expect(nothing.tables).toEqual(fired.tables);
  });

  it('changes nothing on Don’t fire', () => {
    const kept = fireApplied(open, closeFire(sheet(open)));

    expect(kept).toEqual(dinner);
    expect(kept.tables).toBe(dinner.tables);
  });

  it('fires nothing with no connection, and says the app’s line', () => {
    const offline: Room = { ...dinner, strip: 'offline' };
    const lost: Room = { ...open, strip: 'offline' };
    const tried = fireApplied(lost, pressFire(sheet(lost)));

    expect(fireOpened(offline)).toEqual({ ...offline, say: run.offline });
    expect(OFFLINE_LINE).toBe(run.offline);
    expect(tried.say).toBe(run.offline);
    expect(tried.tables).toBe(dinner.tables);
    expect(tried.fired).toEqual([]);
  });

  it('gives a reader who cannot run the floor no sheet', () => {
    const waiter: Room = { ...dinner, manage: false };

    expect(fireOpened(waiter)).toBe(waiter);
  });

  it('says before any press that a later course is not in this demo, and fires nothing (OV-36)', () => {
    const dessert = fireApplied(open, pickCourse(sheet(open), 2));

    expect(lines(dessert).stays).toBe('Moving on to the next course is not part of this demo.');
    expect(outOfDemo(sheet(dessert), 2)).toBe(true);
    expect(pressFire(sheet(dessert))).toEqual(sheet(dessert));
    expect(fireApplied(dessert, pressFire(sheet(dessert))).tables).toEqual(dinner.tables);
  });

  it('gives the Fire button back with the course on now, or an earlier one', () => {
    const back = fireApplied(
      open,
      pickCourse(sheet(fireApplied(open, pickCourse(sheet(open), 2))), 1),
    );

    expect([0, 1].map((course) => outOfDemo(sheet(back), course))).toEqual([false, false]);
    expect(lines(back).button).toBe('Fire main course at 1 table');
    expect(fireApplied(back, pressFire(sheet(back))).tables).toEqual(fired.tables);
  });

  it('shows no story number and no path in the room or the sheet', () => {
    const said = [NO_FIRING, NO_START, NO_NEXT_COURSE, ...Object.values(lines(open)).flat()];

    for (const words of said) expect(words).not.toMatch(/sc-\d|\/demo\//);
    expect(source('ServiceRoomScreen.tsx')).toContain('onPress={() => setNote(NO_START)}');
    expect(source('ServiceUprightParts.tsx')).toContain('onPress={() => press(NO_NEXT_COURSE)}');
    expect(source('ServiceFireScreen.tsx')).toContain('off={!s.online || outOfDemo(s, f.course)}');
  });

  it('keeps the fired table across a visit to Events, as the room’s tables are kept', () => {
    const back = fireOpened(roomAsLeft(roomSeed('weddingDinner'), fired.tables));

    expect(lines(back).toFire).toEqual([]);
    expect(lines(back).scopes[0]).toBe(run.scopeNone);
  });

  it('opens no sheet in any other room of the demo', () => {
    for (const state of ROOM_STATES.filter((name) => name !== 'weddingDinner')) {
      expect(roomFire(roomSeed(state))).toBeNull();
      expect(fireOpened(roomSeed(state))).toEqual(roomSeed(state));
    }
  });
});
