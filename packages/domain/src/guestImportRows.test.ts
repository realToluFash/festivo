import type { ImportRow } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import declaration from '../../../guest-import-rows.json' with { type: 'json' };
import { importRowProblems, refusedRows } from './guestImportRows.ts';

describe('each row, against /guest-import-rows.json', () => {
  it.each(declaration.cases)('$name', ({ row, problems }) => {
    expect(importRowProblems(row as ImportRow)).toEqual(problems);
  });

  it('holds a case for every field the API checks', () => {
    const fields = new Set(declaration.cases.flatMap((one) => one.problems));

    expect([...fields].sort()).toEqual([
      'companions',
      'email',
      'fullName',
      'group',
      'mobile',
      'needs',
    ]);
  });
});

describe('refusedRows', () => {
  it('reads each refused field by the file row it names', () => {
    const refused = refusedRows([
      { propertyPath: 'rows.12.email', message: '', code: 'validation_failed' },
      { propertyPath: 'rows.12.needs.allergies', message: '', code: 'validation_failed' },
      { propertyPath: 'rows.40.listed', message: '', code: 'guest_already_listed' },
      { propertyPath: 'rows', message: '', code: 'validation_failed' },
    ]);

    expect([...refused.keys()]).toEqual([12, 40]);
    expect([...(refused.get(12) ?? [])]).toEqual(['email', 'needs']);
    expect([...(refused.get(40) ?? [])]).toEqual(['listed']);
  });
});
