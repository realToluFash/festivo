import { describe, expect, it } from 'vitest';

import {
  type Decisions,
  type ImportColumn,
  type ImportContext,
  type ReadSheet,
  type Refusals,
  analyse,
  analysePastedImport,
  applyLike,
  chooseMeaning,
  closestGroup,
  columnsMissing,
  columnsOf,
  decide,
  decidedFix,
  emailSuggestion,
  fileRefusal,
  firstColumnMissing,
  headingMeaning,
  importVerbOf,
  likelyNumbers,
  likeProblems,
  planOf,
  readDietary,
  sheetRefusal,
  shownProblems,
  stillRefused,
  undecide,
  goneGuests,
  undecideRefused,
  withRefusals,
  addRefusals,
} from './guestImport.ts';
import { readPastedGuestRows } from './pastedGuestList.ts';

const CONTEXT: ImportContext = {
  groups: [
    { id: 'grp_bride', name: 'Bride’s family' },
    { id: 'grp_friends', name: 'Friends' },
  ],
  guests: [{ id: 'g_emeka', fullName: 'Emeka Obi', email: null, mobile: '+447400123789' }],
  homeCountry: null,
};

const HEADINGS = ['Name', 'Email', 'Mobile', 'Group', 'Plus ones', 'Diet', 'Notes'];

function sheetOf(...rows: string[][]): ReadSheet {
  return { headings: HEADINGS, rows: rows.map((cells, at) => ({ row: at + 2, cells })) };
}

function analysed(...rows: string[][]) {
  const sheet = sheetOf(...rows);

  return analyse(sheet.rows, columnsOf(sheet), CONTEXT);
}

function refusedIn(rows: string[][], refused: Refusals) {
  const sheet = sheetOf(...rows);

  return withRefusals(
    analyse(sheet.rows, columnsOf(sheet), CONTEXT),
    refused,
    sheet.rows,
    columnsOf(sheet),
  );
}

const FINE = ['Ada Obi', 'ada@mail.com', '+44 7400 123123', 'Friends', '1', 'Vegetarian', ''];

describe('headingMeaning', () => {
  it.each([
    ['Full name', 'name'],
    ['Nombre', 'name'],
    ['Nom complet', 'name'],
    ['Nome completo', 'name'],
    ['E-mail', 'email'],
    ['Correo electrónico', 'email'],
    ['Courriel', 'email'],
    ['Téléphone', 'phone'],
    ['Telemóvel', 'phone'],
    ['Teléfono', 'phone'],
    ['Plus ones', 'companions'],
    ['Acompañantes', 'companions'],
    ['Accompagnants', 'companions'],
    ['Acompanhantes', 'companions'],
    ['Grupo', 'group'],
    ['Groupe', 'group'],
    ['Régime alimentaire', 'dietary'],
    ['Alergias', 'dietary'],
    ['Remarques', 'note'],
    ['Observações', 'note'],
  ])('reads “%s” as %s', (heading, meaning) => {
    expect(headingMeaning(heading)).toBe(meaning);
  });

  it('leaves a heading it does not know to decide', () => {
    expect(headingMeaning('Table pref')).toBeNull();
  });
});

describe('columnsOf', () => {
  it('lists each column with its first three values and how its meaning was found', () => {
    const columns = columnsOf({
      headings: ['Nombre', 'Table pref'],
      rows: [
        { row: 2, cells: ['Ada', 'Window'] },
        { row: 3, cells: ['Tomás', ''] },
        { row: 4, cells: ['Claire', 'Band'] },
        { row: 5, cells: ['Femi', 'Door'] },
      ],
    });

    expect(columns).toEqual([
      { heading: 'Nombre', firsts: ['Ada', 'Tomás', 'Claire'], meaning: 'name', how: 'heading' },
      { heading: 'Table pref', firsts: ['Window', '', 'Band'], meaning: null, how: null },
    ]);
  });

  it('takes only the first heading that means Full name', () => {
    const columns = columnsOf({
      headings: ['Name', 'Guest'],
      rows: [{ row: 2, cells: ['a', 'b'] }],
    });

    expect(columns.map((one) => one.meaning)).toEqual(['name', null]);
  });
});

describe('columnsMissing', () => {
  const columns: ImportColumn[] = [
    { heading: 'Name', firsts: [], meaning: 'name', how: 'heading' },
    { heading: 'Table', firsts: [], meaning: null, how: null },
  ];

  it('asks for the column still to decide, and points at it', () => {
    expect(columnsMissing(columns)).toEqual({ kind: 'undecided', count: 1 });
    expect(firstColumnMissing(columns)).toBe(1);
  });

  it('asks for exactly one Full name', () => {
    expect(columnsMissing(chooseMeaning(columns, 1, 'name'))).toEqual({ kind: 'twoNames' });
    expect(firstColumnMissing(chooseMeaning(columns, 1, 'name'))).toBe(1);
    expect(columnsMissing(chooseMeaning(chooseMeaning(columns, 1, 'skip'), 0, 'note'))).toEqual({
      kind: 'noName',
    });
    expect(columnsMissing(chooseMeaning(columns, 1, 'note'))).toBeNull();
  });
});

describe('analyse: each problem in the AC’s table', () => {
  it('passes a row with nothing wrong', () => {
    const { drafts, problems } = analysed(FINE);

    expect(problems).toEqual([]);
    expect(drafts[0]).toMatchObject({
      fullName: 'Ada Obi',
      email: 'ada@mail.com',
      mobile: { countryCode: 'GB', number: '+447400123123' },
      companions: 1,
      diet: ['vegetarian'],
      group: { id: 'grp_friends' },
    });
  });

  it('no name: use the email for now, or drop', () => {
    const [problem] = analysed(['', 'ada@mail.com', '', '', '', '', '']).problems;

    expect(problem?.kind).toBe('noName');
    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['useEmail', 'ada@mail.com'],
    ]);
  });

  it('no name and no email: use the phone for now', () => {
    const [problem] = analysed(['', '', '+44 7400 123123', '', '', '', '']).problems;

    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['usePhone', '+447400123123'],
    ]);
    expect(problem?.inFile).toBe('+44 7400 123123');
  });

  it('a name over 200 characters: cut to 200', () => {
    const [problem] = analysed(['x'.repeat(230), '', '', '', '', '', '']).problems;

    expect(problem?.kind).toBe('longName');
    expect(problem?.detail.count).toBe(230);
    expect(problem?.fixes[0]?.patch?.fullName).toHaveLength(200);
    expect(problem?.name).toBe(`${'x'.repeat(36)}…`);
    expect(problem?.inFile).toBe(`${'x'.repeat(36)}…`);
  });

  it('a likely email typo: the suggestion, as typed, or empty', () => {
    const [problem] = analysed(['Tomás', 'tomas@gmial.con', '', '', '', '', '']).problems;

    expect(problem?.kind).toBe('email');
    expect(problem?.detail.suggestion).toBe('tomas@gmail.com');
    expect(problem?.fixes.map((fix) => fix.key)).toEqual(['suggest', 'asTyped', 'emailEmpty']);
  });

  it('an email that isn’t one cannot be kept as typed', () => {
    const [problem] = analysed(['Tomás', 'tomas at mail', '', '', '', '', '']).problems;

    expect(problem?.fixes.map((fix) => fix.key)).toEqual(['emailEmpty']);
  });

  it('a phone with no country code: add the file’s most common one, or leave empty', () => {
    const { problems } = analysed(FINE, ['Bisi', '', '07400 123457', '', '', '', '']);
    const problem = problems[0];

    expect(problem?.kind).toBe('noCode');
    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['addCode', '+44'],
      ['phoneEmpty', undefined],
    ]);
    expect(problem?.fixes[0]?.patch?.mobile).toEqual({
      countryCode: 'GB',
      number: '+447400123457',
    });
    expect(problem?.fixes[0]?.done).toBe('+44 7400 123457');
  });

  it('a phone too short for its country: leave empty, or drop', () => {
    const [problem] = analysed(['Claire', '', '+44 7700 90', '', '', '', '']).problems;

    expect(problem).toMatchObject({ kind: 'phoneLength', detail: { too: 'short', country: 'GB' } });
    expect(problem?.fixes.map((fix) => fix.key)).toEqual(['phoneEmpty']);
  });

  it('a phone of a possible length that is no number in its country: leave empty, or drop', () => {
    const [problem] = analysed(['Sanne', '', '+31 6 1234', '', '', '', '']).problems;

    expect(problem).toMatchObject({ kind: 'phoneLength', detail: { too: 'short', country: 'NL' } });
  });

  it('holds an explicit number that fails its numbering plan before Create', () => {
    const analysis = analysed(
      ['Ada Obi', '', '+44 7700 900123', '', '', '', ''],
      ['Bisi', '', '+44 7911 123456', '', '', '', ''],
    );

    expect(analysis.problems).toMatchObject([
      { id: '2:phoneInvalid', fixes: [{ key: 'phoneEmpty' }] },
    ]);
    expect(planOf(analysis, {}).openRows).toEqual([2]);
    expect(planOf(analysis, { '2:phoneInvalid': 'phoneEmpty' }).rows[0]?.mobile).toBeNull();
    expect(planOf(analysis, { '2:phoneInvalid': 'drop' }).rows.map(({ row }) => row)).toEqual([3]);
  });

  it('offers the spreadsheet’s most common code only where the fix would give a valid number', () => {
    const sheet = sheetOf(
      ['Ada', '', '+1 202 555 0101'],
      ['Ben', '', '+1 202 555 0102'],
      ['Cara', '', '+1 202 555 0103'],
      ['Dele', '', '202 555 0134'],
      ['Emeka', '', '202 555 0135'],
      ['Funmi', '', '123 456 7890'],
    );
    const analysis = analyse(sheet.rows, columnsOf(sheet), { ...CONTEXT, homeCountry: 'NG' });
    const first = decide({}, '5:noCode', 'addCode');
    const similar = likeProblems(analysis.problems, first, '5:noCode');
    expect(similar).toEqual(['6:noCode']);
    const applied = applyLike(first, similar, 'addCode');
    expect(planOf(analysis, applied).openRows).toEqual([7]);
    const plan = planOf(analysis, decide(applied, '7:noCode', 'phoneEmpty'));
    expect(plan.rows.slice(-3).map(({ mobile }) => mobile?.number ?? null)).toEqual([
      '+12025550134',
      '+12025550135',
      null,
    ]);
  });

  it('companions that aren’t a number from 0 to 10: each likely number, or none', () => {
    const [problem] = analysed(['Ngozi', '', '', '', 'yes, 2 kids', '', '']).problems;

    expect(problem?.kind).toBe('companions');
    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['companions', 2],
      ['companionsNone', undefined],
    ]);
  });

  it('a dietary value that could be an allergy or a preference', () => {
    const [problem] = analysed(['Pedro', '', '', '', '', 'no nuts!!', '']).problems;

    expect(problem).toMatchObject({ kind: 'dietary', detail: { ambiguous: true } });
    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['allergy', 'tree_nuts'],
      ['preference', 'no nuts!!'],
      ['noteOnly', 'no nuts!!'],
    ]);
  });

  it('a dietary value it does not recognise: as a note', () => {
    const [problem] = analysed(['Pedro', '', '', '', '', 'Raw food', '']).problems;

    expect(problem?.fixes.map((fix) => fix.key)).toEqual(['noteOnly']);
  });

  it('a group that does not exist: the closest, or create it', () => {
    const [problem] = analysed(['Sade', '', '', 'Brides familly', '', '', '']).problems;

    expect(problem?.kind).toBe('group');
    expect(problem?.fixes.map((fix) => [fix.key, fix.value])).toEqual([
      ['closest', 'Bride’s family'],
      ['createGroup', 'Brides familly'],
    ]);
  });

  it('twice in the file: keep one', () => {
    const { problems } = analysed(FINE, ['Ada O.', 'ADA@mail.com', '', '', '', '', '']);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      row: 3,
      kind: 'twice',
      detail: { first: 2, same: 'email' },
      inFile: 'ADA@mail.com',
    });
  });

  it('already on the list: skip, or update their details', () => {
    const [problem] = analysed([
      'Emeka Obi',
      '',
      '+44 7400 123789',
      'Friends',
      '',
      'Vegetarian',
      '',
    ]).problems;

    expect(problem).toMatchObject({
      kind: 'onList',
      detail: { listed: 'Emeka Obi', same: 'mobile', group: 'Friends', typed: 'Vegetarian' },
      inFile: '+44 7400 123789',
    });
    expect(problem?.fixes.map((fix) => fix.key)).toEqual(['skip', 'update']);
  });
});

describe('planOf', () => {
  const analysis = analysed(
    FINE,
    ['Tomás', 'tomas@gmial.con', '', '', '', '', ''],
    ['Claire', '', '+44 7700 90', '', '', '', ''],
    ['Emeka Obi', '', '+44 7400 123789', 'Friends', '', '', ''],
    ['Ada O.', 'ada@mail.com', '', '', '3', '', ''],
  );
  const decided = {
    '3:email': 'suggest',
    '4:phoneLength': 'drop',
    '5:onList': 'update',
    '6:twice': 'keepOne',
  };

  it('counts each row by what was decided', () => {
    const plan = planOf(analysis, decided);

    expect(plan).toMatchObject({
      created: 2,
      fixed: 3,
      updated: 1,
      dropped: 1,
      skipped: 0,
      open: 0,
    });
    expect(plan.rows.map((row) => row.row)).toEqual([2, 3, 5]);
    expect(plan.rows[1]?.email).toBe('tomas@gmail.com');
    expect(plan.rows[2]?.update).toBe('g_emeka');
    expect(plan.rows[0]?.companions).toBe(3);
    expect(plan.people).toBe(1 + 3 + 1);
  });

  it('leaves a row with a problem undecided open, and sends none of it', () => {
    const plan = planOf(analysis, undecide(decided, '3:email'));

    expect(plan.open).toBe(1);
    expect(plan.openRows).toEqual([3]);
    expect(plan.rows.map((row) => row.row)).toEqual([2, 5]);
  });

  it('drops the whole row when one of its problems is dropped', () => {
    const two = analysed(['', 'bad', '', '', '', '', '']);
    const plan = planOf(two, decide({}, '2:noName', 'drop'));

    expect(plan.dropped).toBe(1);
    const email = two.problems.find((one) => one.kind === 'email');
    expect(
      email == null ? null : decidedFix(email, two.problems, { '2:noName': 'drop' })?.key,
    ).toBe('drop');
    expect(shownProblems(two.problems, { '2:noName': 'drop' }, 'open')).toEqual([]);
  });

  it('sends nothing the API’s checks would refuse', () => {
    expect(stillRefused(planOf(analysis, decided))).toEqual([]);
  });
});

describe('importVerbOf', () => {
  const plan = (created: number, updated: number, open: number) => ({ created, updated, open });

  it('creates while anyone would be created, updates or not', () => {
    expect(importVerbOf(plan(1, 3, 0))).toBe('create');
  });

  it('updates when the decided rows only update guests, open rows or not', () => {
    expect(importVerbOf(plan(0, 4, 0))).toBe('update');
    expect(importVerbOf(plan(0, 4, 2))).toBe('update');
  });

  it('still asks to create while rows are open and nothing is decided', () => {
    expect(importVerbOf(plan(0, 0, 3))).toBe('create');
  });

  it('does nothing when every row is skipped or dropped', () => {
    expect(importVerbOf(plan(0, 0, 0))).toBe('nothing');
  });
});

describe('withRefusals', () => {
  it('reopens a row the API refused, which the device found nothing wrong with', () => {
    const analysis = refusedIn(
      [FINE],
      addRefusals(new Map(), new Map([[2, new Set(['email'])]]), 'update'),
    );

    expect(analysis.problems).toMatchObject([
      { id: '2:refused:email', kind: 'refused', detail: { field: 'email', verb: 'update' } },
    ]);
    expect(planOf(analysis, {}).open).toBe(1);
  });

  it('reopens a row decided as an update when the API refuses one of its fields', () => {
    const analysis = refusedIn(
      [['Emeka Obi', '', '+44 7400 123789', '', '', '', '']],
      new Map([[2, new Map([['mobile', 'update' as const]])]]),
    );

    expect(analysis.problems.map((one) => one.id)).toEqual(['2:onList', '2:refused:mobile']);
    expect(planOf(analysis, { '2:onList': 'update' }).openRows).toEqual([2]);
  });

  it('shows a refused mobile as the file has it, not as it was sent', () => {
    const analysis = refusedIn(
      [['Bisi Adeyemi', '', '+44 7400 123457', '', '', '', '']],
      new Map([[2, new Map([['mobile', 'create' as const]])]]),
    );

    expect(analysis.problems.find((one) => one.kind === 'refused')?.inFile).toBe('+44 7400 123457');
  });

  it('shows a refused mobile from the first phone column alone, the one that was sent', () => {
    const headings = ['Name', 'Mobile', 'Phone'];
    const rows = [{ row: 2, cells: ['Bisi Adeyemi', '+44 7400 123457', '+44 20 7946 0000'] }];
    const columns = columnsOf({ headings, rows });
    const analysis = withRefusals(
      analyse(rows, columns, CONTEXT),
      new Map([[2, new Map([['mobile', 'create' as const]])]]),
      rows,
      columns,
    );

    expect(analysis.problems.find((one) => one.kind === 'refused')?.inFile).toBe('+44 7400 123457');
  });

  it('shows refused needs in the file’s own words, diet and notes together', () => {
    const analysis = refusedIn(
      [['Bisi Adeyemi', '', '', '', '', 'Vegetarian', 'step-free access']],
      new Map([[2, new Map([['needs', 'create' as const]])]]),
    );

    expect(analysis.problems.find((one) => one.kind === 'refused')?.inFile).toBe(
      'Vegetarian, step-free access',
    );
  });

  it('adds no second problem for a field the device already found wrong', () => {
    const analysis = refusedIn(
      [['Ada Obi', 'ada@', '', '', '', '', '']],
      new Map([[2, new Map([['email', 'create' as const]])]]),
    );

    expect(analysis.problems.map((one) => one.kind)).toEqual(['email']);
  });

  it('reopens a field the host decided a fix for when the API refuses it', () => {
    const sheet = sheetOf(['Ada Obi', '', '07400 123123', '', '', '', '']);
    const analysis = analyse(sheet.rows, columnsOf(sheet), { ...CONTEXT, homeCountry: 'GB' });
    const rows = new Map([[2, new Set(['mobile'])]]);
    const refused = addRefusals(new Map(), rows, 'create');
    const decided = { '2:noCode': 'addCode' };
    const columns = columnsOf(sheet);
    expect(planOf(withRefusals(analysis, refused, sheet.rows, columns), decided).openRows).toEqual(
      [],
    );

    const decisions = undecideRefused(analysis, decided, rows);

    expect(decisions).toEqual({});
    expect(
      planOf(withRefusals(analysis, refused, sheet.rows, columns), decisions).openRows,
    ).toEqual([2]);
  });
});

describe('addRefusals (sc-132259)', () => {
  it('keeps every earlier refusal, each with the press that refused it', () => {
    const first = addRefusals(
      new Map(),
      new Map([
        [3, new Set(['mobile'])],
        [4, new Set(['mobile'])],
      ]),
      'create',
    );
    const both = addRefusals(first, new Map([[2, new Set(['email'])]]), 'update');

    expect(both).toEqual(
      new Map([
        [3, new Map([['mobile', 'create']])],
        [4, new Map([['mobile', 'create']])],
        [2, new Map([['email', 'update']])],
      ]),
    );
    expect(first.has(2)).toBe(false);
  });

  it('keeps both refusals of a row refused on one field and then another', () => {
    const once = addRefusals(new Map(), new Map([[2, new Set(['mobile'])]]), 'create');
    const twice = addRefusals(once, new Map([[2, new Set(['email'])]]), 'update');
    const analysis = refusedIn(
      [['Ada Obi', 'ada@example.com', '+44 7400 123123', '', '', '', '']],
      twice,
    );

    expect(analysis.problems).toMatchObject([
      { id: '2:refused:mobile', detail: { verb: 'create' } },
      { id: '2:refused:email', detail: { verb: 'update' } },
    ]);
    expect(planOf(analysis, { '2:refused:mobile': 'phoneEmpty' }).openRows).toEqual([2]);
    expect(
      planOf(analysis, { '2:refused:mobile': 'phoneEmpty', '2:refused:email': 'emailEmpty' })
        .rows[0],
    ).toMatchObject({ email: null, mobile: null });
  });
});

describe('a row whose guest was deleted before Update (sc-129650)', () => {
  const EMEKA_ROW = ['Emeka Obi', '', '+44 7400 123789', '', '', '', ''];
  const refused = new Map([[2, new Set(['update'])]]);

  it('names the guest each refused update was updating', () => {
    const analysis = analysed(EMEKA_ROW);

    expect(goneGuests(analysis, { '2:onList': 'update' }, refused)).toEqual(
      new Map([[2, 'g_emeka']]),
    );
    expect(goneGuests(analysis, { '2:onList': 'skip' }, refused)).toEqual(new Map());
  });

  it('reopens a row matching nobody as gone, undecided, even while the list still holds them', () => {
    const sheet = sheetOf(EMEKA_ROW);
    const analysis = analyse(sheet.rows, columnsOf(sheet), {
      ...CONTEXT,
      gone: new Map([[2, 'g_emeka']]),
    });

    expect(analysis.problems).toMatchObject([
      { id: '2:gone', kind: 'gone', inFile: '+44 7400 123789', fixes: [{ key: 'addNew' }] },
    ]);
    expect(planOf(analysis, {}).openRows).toEqual([2]);
    expect(planOf(analysis, { '2:gone': 'addNew' })).toMatchObject({ created: 1, updated: 0 });
    expect(planOf(analysis, { '2:gone': 'addNew' }).rows[0]).not.toHaveProperty('update');
    expect(planOf(analysis, { '2:gone': 'drop' })).toMatchObject({ rows: [], dropped: 1 });
  });

  it('matches another guest with the same number, and undoes the Update decided for the first', () => {
    const sheet = sheetOf(EMEKA_ROW);
    const analysis = analyse(sheet.rows, columnsOf(sheet), {
      ...CONTEXT,
      guests: [
        ...CONTEXT.guests,
        { id: 'g_ada', fullName: 'Ada Okafor', email: null, mobile: '+447400123789' },
      ],
      gone: new Map([[2, 'g_emeka']]),
    });

    expect(analysis.problems).toMatchObject([
      { id: '2:onList', kind: 'onList', detail: { listed: 'Ada Okafor' } },
    ]);
    expect(undecideRefused(analysis, { '2:onList': 'update' }, refused)).toEqual({});
  });
});

describe('the small readers', () => {
  it('finds each likely number in words or digits', () => {
    expect(likelyNumbers('yes, 2 kids')).toEqual([2]);
    expect(likelyNumbers('dos')).toEqual([2]);
    expect(likelyNumbers('12')).toEqual([]);
  });

  it('suggests a fix for a typo only', () => {
    expect(emailSuggestion('ada@hotmial.com')).toBe('ada@hotmail.com');
    expect(emailSuggestion('ada@mail.com')).toBeNull();
  });

  it('reads a diet named alone and an allergen named with an allergy', () => {
    expect(readDietary('Vegan; nut allergy')).toEqual({
      allergies: ['tree_nuts'],
      diet: ['vegan'],
      open: [],
    });
  });

  it('finds the closest group by a letter or two', () => {
    expect(closestGroup(CONTEXT.groups, 'Frends')?.id).toBe('grp_friends');
    expect(closestGroup(CONTEXT.groups, 'Work')).toBeNull();
  });

  it('refuses a file by its type and size, and a sheet by its rows', () => {
    expect(fileRefusal('plan.pdf', 10)).toBe('type');
    expect(fileRefusal('Guests.xlsx', 6 * 1024 * 1024)).toBe('size');
    expect(fileRefusal('Guests.CSV', 10)).toBeNull();
    expect(sheetRefusal({ headings: ['Name'], rows: [] })).toBe('empty');
    expect(
      sheetRefusal({
        headings: ['Name'],
        rows: Array.from({ length: 5_001 }, (_, at) => ({ row: at + 2, cells: ['x'] })),
      }),
    ).toBe('rows');
  });
});

describe('analysePastedImport', () => {
  const context = { ...CONTEXT, homeCountry: 'NG' };
  const analyseList = (text: string, decisions: Decisions = {}) =>
    analysePastedImport(readPastedGuestRows(text, 'NG'), decisions, context, new Map());

  it('settles the worked example using the nameless row’s phone as pasted', () => {
    const text = [
      'Good morning, here is our side 🙏🏾',
      '1. Chief Mrs Adaeze Okonkwo 0803 123 4567',
      '2. Dr & Mrs Bello +44 7911 123456',
      '3. Tunde Ade + 2',
      '4) Funmi Bakare - funmi.bakare@example.com',
      '5. 0812 345 6789',
      '• Uncle Segun',
      '08099887766',
    ].join('\n');
    const analysis = analyseList(text);
    expect(planOf(analysis, {}, true).openRows).toEqual([2, 6, 7]);
    expect(analysis.drafts.map(({ fullName }) => fullName)).toEqual([
      'Good morning, here is our side 🙏🏾',
      'Chief Mrs Adaeze Okonkwo',
      'Dr & Mrs Bello',
      'Tunde Ade',
      'Funmi Bakare',
      '',
      'Uncle Segun',
    ]);

    const first = decide({ '1:rowDrop': 'drop' }, '2:noCode', 'addCode');
    const similar = likeProblems(analysis.problems, first, '2:noCode');
    expect(similar).toEqual(['6:noCode', '7:noCode']);
    const afterCodes = applyLike(first, similar, 'addCode');
    expect(planOf(analyseList(text, afterCodes), afterCodes, true).openRows).toEqual([6]);

    const noName = analysis.problems.find(({ id }) => id === '6:noName')!;
    const settled = decide(afterCodes, noName.id, 'usePhone');
    expect(decidedFix(noName, analysis.problems, settled)).toMatchObject({
      key: 'usePhone',
      value: '0812 345 6789',
    });
    const plan = planOf(analyseList(text, settled), settled, true);
    expect(plan).toMatchObject({ open: 0, dropped: 1, created: 6 });
    expect(plan.rows).toMatchObject([
      { row: 2, mobile: { countryCode: 'NG', number: '+2348031234567' } },
      { row: 3, mobile: { number: '+447911123456' } },
      { row: 4, companions: 2 },
      { row: 5, email: 'funmi.bakare@example.com' },
      {
        row: 6,
        fullName: '0812 345 6789',
        mobile: { countryCode: 'NG', number: '+2348123456789' },
      },
      { row: 7, mobile: { countryCode: 'NG', number: '+2348099887766' } },
    ]);
  });

  it('offers the event organisation’s code even when most numbers have +44', () => {
    const analysis = analyseList('Ada +44 7400 123123\nBisi +44 7400 123124\nTunde 0803 123 4567');

    expect(analysis.problems.find(({ id }) => id === '3:noCode')).toMatchObject({
      detail: { code: '+234', country: 'NG' },
      fixes: [
        { key: 'addCode', value: '+234', patch: { mobile: { number: '+2348031234567' } } },
        { key: 'phoneEmpty' },
      ],
    });
  });

  it('offers Add +1 only to valid pasted local numbers and leaves the invalid row open after bulk apply', () => {
    const rows = readPastedGuestRows('Ada 202 555 0134\nBen 202 555 0135\nCara 123 456 7890', 'US');
    const read = (decisions: Decisions) =>
      analysePastedImport(rows, decisions, { ...CONTEXT, homeCountry: 'US' }, new Map());
    const analysis = read({});

    expect(analysis.problems.filter(({ kind }) => kind !== 'rowDrop')).toMatchObject([
      { id: '1:noCode', fixes: [{ key: 'addCode', value: '+1' }, { key: 'phoneEmpty' }] },
      { id: '2:noCode', fixes: [{ key: 'addCode', value: '+1' }, { key: 'phoneEmpty' }] },
      { id: '3:noCode', fixes: [{ key: 'phoneEmpty' }] },
    ]);
    expect(planOf(analysis, {}, true).openRows).toEqual([1, 2, 3]);

    const first = decide({}, '1:noCode', 'addCode');
    const similar = likeProblems(analysis.problems, first, '1:noCode');
    expect(similar).toEqual(['2:noCode']);

    const applied = applyLike(first, similar, 'addCode');
    const plan = planOf(read(applied), applied, true);
    expect(plan.openRows).toEqual([3]);
    expect(plan.rows.map(({ mobile }) => mobile?.number)).toEqual(['+12025550134', '+12025550135']);

    const settled = decide(applied, '3:noCode', 'phoneEmpty');
    expect(planOf(read(settled), settled, true).rows.at(-1)).toMatchObject({
      row: 3,
      mobile: null,
    });
  });

  it('flags a Dutch mobile of a length the Netherlands uses that is too short to be one (sc-183962)', () => {
    const analysis = analyseList('Sanne de Vries +31 6 1234\nDr & Mrs Bello +44 7911 123456');
    const plan = planOf(analysis, {}, true);

    expect(analysis.problems.filter(({ kind }) => kind !== 'rowDrop')).toMatchObject([
      {
        id: '1:phoneLength',
        detail: { too: 'short', country: 'NL' },
        inFile: '+31 6 1234',
        fixes: [{ key: 'phoneEmpty' }],
      },
    ]);
    expect(plan.openRows).toEqual([1]);
  });

  it('holds a pasted explicit number that fails its numbering plan before Create', () => {
    const analysis = analyseList('Ada Obi +44 7700 900123\nBisi +44 7911 123456');

    expect(analysis.problems.find(({ id }) => id === '1:phoneInvalid')?.fixes).toMatchObject([
      { key: 'phoneEmpty' },
    ]);
    expect(planOf(analysis, {}, true).openRows).toEqual([1]);
  });

  it('offers only valid choices and keeps a length warning only when every candidate fails on length', () => {
    const text = [
      'Ada 123 456 7890 / 202 555 0123 / +44 7911 123456',
      'Ben +1 123 456 7890 / +44 7911 123456',
      'Cara 123 456 7890 / 012 345 6789',
      'Dele 202 555 012 / 202 555 013',
      'Emeka 202 555 012 / +44 7700 900123',
    ].join('\n');
    const rows = readPastedGuestRows(text, 'US');
    const read = (decisions: Decisions) =>
      analysePastedImport(rows, decisions, { ...CONTEXT, homeCountry: 'US' }, new Map());
    const analysis = read({});
    const problems = analysis.problems.filter(({ kind }) => kind !== 'rowDrop');
    expect(problems).toMatchObject([
      {
        id: '1:phoneChoices',
        detail: { count: 3 },
        fixes: [{ value: '+1 202 555 0123' }, { value: '+44 7911 123456' }],
      },
      {
        id: '2:phoneChoices',
        detail: { count: 2 },
        fixes: [{ value: '+44 7911 123456' }],
      },
      { id: '3:phoneInvalid', detail: { multipleNumbers: true }, fixes: [{ key: 'phoneEmpty' }] },
      { id: '4:phoneLength', detail: { too: 'short' }, inFile: '202 555 012' },
      { id: '5:phoneInvalid', detail: { multipleNumbers: true }, fixes: [{ key: 'phoneEmpty' }] },
    ]);

    for (const [value, number] of [
      ['+1 202 555 0123', '+12025550123'],
      ['+44 7911 123456', '+447911123456'],
    ]) {
      const decisions = decide({}, '1:phoneChoices', `useNumber:${value}`);
      expect(planOf(read(decisions), decisions, true).rows[0]?.mobile?.number).toBe(number);
    }
  });

  it('shows the first number as a length problem when none of the numbers is valid', () => {
    const analysis = analyseList('Aunty Bisi 0803 111 / 0705 333');

    expect(analysis.problems.filter(({ kind }) => kind !== 'rowDrop')).toMatchObject([
      {
        id: '1:phoneLength',
        detail: { too: 'short', country: 'NG' },
        inFile: '0803 111',
        fixes: [{ key: 'phoneEmpty' }],
      },
    ]);
    expect(planOf(analysis, {}, true).openRows).toEqual([1]);
  });
});
