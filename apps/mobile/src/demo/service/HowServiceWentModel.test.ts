import { describe, expect, it } from 'vitest';

import {
  APP_STATES,
  CSV_FILES,
  EMPTY,
  NONE,
  NOT_AGAIN,
  NOT_FIRED,
  courseCells,
  csvField,
  csvOf,
  declinedCells,
  downloadedLine,
  filesOf,
  flagCells,
  headerLine,
  hswStateOf,
  insteadWords,
  medianSeconds,
  overviewLine,
  personCells,
  ranOutCells,
  requestTotal,
  rowShown,
  summaryOf,
  waitMinutes,
  waitWord,
  zipName,
} from './HowServiceWentModel.ts';

describe('the waits', () => {
  it('rounds to the nearest whole minute, half up', () => {
    expect(waitMinutes(89)).toBe(1);
    expect(waitMinutes(90)).toBe(2);
    expect(waitMinutes(17 * 60 + 40)).toBe(18);
  });

  it('takes the mean of the two middle waits of an even count, then rounds', () => {
    expect(medianSeconds([600, 60, 900, 120])).toBe(360);
    expect(waitWord(medianSeconds([600, 60, 900, 120]))).toBe('6 min');
    expect(medianSeconds([300, 100, 200])).toBe(200);
    expect(medianSeconds([])).toBeNull();
  });
});

describe('the header', () => {
  it('reads when service started and ended and how many courses fired', () => {
    expect(headerLine(summaryOf('populated'))).toBe(
      'Started 19:32 · ended 22:05 · 3 of 4 courses fired',
    );
    expect(headerLine(summaryOf('notFired'))).toBe(
      'Started 19:32 · ended 19:38 · 0 of 4 courses fired',
    );
  });
});

describe('Courses', () => {
  it('reads Not fired with None in every figure for a course never fired', () => {
    const coffee = summaryOf('populated').courses[3];
    expect(coffee && courseCells(coffee)).toEqual([
      'Coffee',
      NOT_FIRED,
      NONE,
      NONE,
      NONE,
      NONE,
      NONE,
      NONE,
    ]);
  });

  it('reads None in the times and waits of a course fired with nobody served', () => {
    const coffee = summaryOf('nobodyServed').courses[3];
    expect(coffee && courseCells(coffee)).toEqual([
      'Coffee',
      '22:01',
      NONE,
      NONE,
      '0 of 103',
      NONE,
      NONE,
      '0',
    ]);
  });

  it('reads guests served as served of due', () => {
    const starter = summaryOf('populated').courses[0];
    expect(starter && courseCells(starter)[4]).toBe('108 of 110');
  });
});

describe('the other cards', () => {
  const night = summaryOf('populated');

  it('words what the guests got instead, and Not again', () => {
    const plantain = night.ranOut[1];
    expect(plantain && insteadWords(plantain)).toEqual(['Moin moin · 5', 'Without Plantain · 8']);
    expect(plantain && ranOutCells(plantain)[4]).toBe(NOT_AGAIN);
    const chicken = night.ranOut[0];
    expect(chicken && ranOutCells(chicken)[3]).toBe('20:31 · Tayo Bamidele');
  });

  it('reads None for a diet where an allergy counts what it rules out', () => {
    expect(night.flags.map(flagCells).map((c) => c[3])).toEqual(['0', '1', NONE, NONE]);
  });

  it('keeps the requests and declines none on a quiet night', () => {
    const s = summaryOf('quiet');
    expect(s.requests.length).toBeGreaterThan(0);
    expect(s.declined).toHaveLength(0);
    expect(requestTotal(s.requests)[2]).toBe('0');
    expect(EMPTY.declined).toBe('No request was declined.');
  });

  it('gives a person no median wait', () => {
    const mei = night.sections[0]?.people[0];
    expect(mei && personCells(mei)[3]).toBe('');
  });

  it('totals the requests and quotes each decline reason', () => {
    expect(requestTotal(night.requests)).toEqual(['All requests', '16', '2', '1', '19']);
    const first = night.declined[0];
    expect(first && declinedCells(first)[0]).toBe('“Sorry, the kitchen has no more bread rolls.”');
  });

  it('empties every card but Courses and Sections before any course is fired', () => {
    const s = summaryOf('notFired');
    expect(
      [s.sentBack, s.ranOut, s.flags, s.requests, s.declined].every((x) => x.length === 0),
    ).toBe(true);
    expect(s.kitchen.every((k) => k.items.length === 0)).toBe(true);
    expect(s.sections.every((x) => x.people.length === 0)).toBe(true);
    expect(EMPTY.kitchen).toBe('No item was preparing.');
    expect(EMPTY.flags).toBe('No flagged guest was due an order.');
  });
});

function recordsOf(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' && body[i + 1] === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      i += 1;
    } else field += ch;
  }
  return records;
}

describe('Download CSV', () => {
  const night = summaryOf('populated');

  it('names the zip for the event’s first day and says eight files', () => {
    expect(zipName(night)).toBe('how-service-went-2026-11-28.zip');
    expect(downloadedLine(night)).toBe('Downloaded how-service-went-2026-11-28.zip · 8 CSV files');
  });

  it('quotes a field holding a comma, a quote or a line break, its quotes doubled', () => {
    expect(csvField('Table 7')).toBe('Table 7');
    expect(csvField('Sorry, no')).toBe('"Sorry, no"');
    expect(csvField('a "b"')).toBe('"a ""b"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
  });

  it('writes UTF-8 with a byte order mark and CRLF line ends', () => {
    expect(csvOf(['A', 'B'], [[1, 'x']])).toBe('\uFEFFA,B\r\n1,x\r\n');
  });

  it('always holds eight files, an empty table keeping its header row', () => {
    const files = filesOf(summaryOf('quiet'));
    expect(files.map((f) => f.name)).toEqual([...CSV_FILES]);
    expect(files.find((f) => f.name === 'what-ran-out.csv')?.text.split('\r\n')).toHaveLength(2);
  });

  it('writes times in ISO 8601 with the event’s offset and waits in whole seconds', () => {
    const courses = filesOf(night)[0]?.text.split('\r\n')[1];
    expect(courses).toBe(
      'Starter,2026-11-28T19:40:00+00:00,2026-11-28T19:52:00+00:00,2026-11-28T20:21:00+00:00,108,110,1060,2470,3',
    );
  });

  it('heads guests served and guests due as two columns', () => {
    expect(filesOf(night)[0]?.text.split('\r\n')[0]).toBe(
      '\uFEFFCourse,Fired at,First served,Last served,Guests served,Guests due,Median wait,Longest wait,Tables behind',
    );
  });

  it.each(['populated', 'notFired', 'nobodyServed', 'quiet'] as const)(
    'gives every data row as many fields as its header, %s',
    (state) => {
      for (const file of filesOf(summaryOf(state))) {
        const [header, ...rows] = recordsOf(file.text);
        for (const row of rows)
          expect([file.name, row.length]).toEqual([file.name, header?.length]);
      }
    },
  );

  it('writes the No section row and a helper’s line in sections-and-waiters.csv', () => {
    const text = filesOf(night).find((f) => f.name === 'sections-and-waiters.csv')?.text ?? '';
    const rows = recordsOf(text);
    expect(rows).toContainEqual(['Section C', 'Tomi Ade', '1', '4', '', '4', '1', '0']);
    expect(rows.at(-2)).toEqual(['No section', '', '1', '8', '1100', '6', '1', '0']);
    expect(rows.at(-1)?.slice(0, 2)).toEqual(['No section', 'Grace Udo']);
  });
});

describe('the row on Overview', () => {
  it('shows to readers with service.manage or reports.read once service has ended', () => {
    expect(rowShown('Can view', true)).toBe(true);
    expect(rowShown('Can run the floor', true)).toBe(true);
    expect(rowShown('Can work the floor', true)).toBe(false);
    expect(rowShown('Can work the pass', true)).toBe(false);
    expect(rowShown('Can view', true, true)).toBe(false);
    expect(rowShown('Can check guests in', true, true)).toBe(false);
    expect(rowShown('Can edit', true, true)).toBe(true);
    expect(rowShown('Can run the floor', true, true)).toBe(true);
    expect(rowShown('Lead', false)).toBe(false);
  });

  it('says when service ended, and the day once it is another day', () => {
    const night = summaryOf('populated');
    expect(overviewLine(night, true)).toBe('Service ended at 22:05 · 3 of 4 courses fired');
    expect(overviewLine(night, false)).toBe(
      'Service ended Saturday, Nov 28 · 3 of 4 courses fired',
    );
  });

  it('reads an unknown state as populated, and the app has no download states', () => {
    expect(hswStateOf('nope')).toBe('populated');
    expect(APP_STATES).not.toContain('downloaded');
  });
});
