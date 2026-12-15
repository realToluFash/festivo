import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { asFireResult, asServiceRoom } from './serviceRoom.ts';

/** The room as ServiceRunTest proves the API answers it. */
const fixture = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../services/api/tests/Fixtures/ServiceRoom/room.json'),
    'utf8',
  ),
) as { room: Record<string, unknown>; result: unknown };

describe('asServiceRoom', () => {
  it('parses the room the API answers, its cues and each table’s fires', () => {
    const room = asServiceRoom(fixture.room);

    expect(room).toMatchObject({ phase: 'on', course: { name: 'Starter', number: 1 } });
    expect(room?.tables[0]?.fired).toEqual({
      '01a224ff-4485-7642-87b6-dce509b39316': '2027-03-06T19:00:00.000+00:00',
    });
    expect([room?.suggestion?.course.name, room?.prompt?.item.title]).toEqual([
      'Main',
      'Main course',
    ]);
  });

  it('reads a table never fired, which PHP encodes as an empty list, as fired nowhere', () => {
    const tables = [{ ...(fixture.room.tables as object[])[0], fired: [] }];

    expect(asServiceRoom({ ...fixture.room, tables })?.tables[0]?.fired).toEqual({});
  });

  it('answers null for a shape it does not know', () => {
    expect(asServiceRoom({ ...fixture.room, phase: 'paused' })).toBeNull();
  });
});

describe('asFireResult', () => {
  it('parses what a fire did by table', () => {
    expect(asFireResult(fixture.result)).toEqual({
      fired: ['table:t1'],
      already: [],
      refused: [{ table: 'table:t2', reason: 'noOneSeated' }],
      movedTo: null,
    });
  });
});
