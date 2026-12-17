import { describe, expect, it } from 'vitest';

import { IW, decide, fixesOf, importStart, likeRows, planImport } from './guestImport.ts';
import {
  NIGERIA,
  PLAN_CHECKS,
  PLAN_MIXED,
  US,
  decidePart,
  likePaste,
  pasteImport,
  pastePeople,
  pasteRows,
  planInLang,
} from './pasteList.ts';

const phoneOf = (text: string, row: number) =>
  pasteRows(text, US)
    .find((one) => one.row === row)
    ?.issues.find((one) => one.part === 'phone');

describe('Fix rows offers a phone fix only for a number its plan accepts (sc-183965)', () => {
  it('offers Add +1 for a valid US local number and only Leave empty for one whose area code starts 1', () => {
    expect(phoneOf(PLAN_CHECKS, 1)?.fixes.map((fix) => fix.label)).toEqual([
      'Add +1',
      'Leave empty',
    ]);
    expect(phoneOf(PLAN_CHECKS, 1)?.fixes[0]?.done).toBe('Phone: +1 202 555 0134');
    const invalid = phoneOf(PLAN_CHECKS, 3);
    expect(invalid?.sentence).toBe(
      'This number has no country code and is invalid for the US (+1).',
    );
    expect(invalid?.fixes.map((fix) => fix.label)).toEqual(['Leave empty']);
  });

  it('offers only the numbers each plan accepts on a line of several', () => {
    expect(phoneOf(PLAN_MIXED, 2)?.fixes.map((fix) => fix.label)).toEqual([
      'Use +1 202 555 0123',
      'Use +44 7911 123456',
    ]);
    expect(phoneOf(PLAN_MIXED, 3)?.fixes.map((fix) => fix.label)).toEqual(['Use +44 7911 123456']);
  });

  it('says none of the numbers can be used when one fails on its digits, and keeps the length warning when all fail on length', () => {
    expect(phoneOf(PLAN_CHECKS, 4)).toMatchObject({
      kind: 'numbers',
      sentence: 'None of these phone numbers can be used.',
    });
    expect(phoneOf(PLAN_CHECKS, 4)?.fixes.map((fix) => fix.label)).toEqual(['Leave empty']);
    expect(phoneOf(PLAN_CHECKS, 5)).toMatchObject({
      kind: 'phoneLength',
      sentence: 'This number is too short for the US.',
    });
  });

  it('holds +44 7700 900123 as Phone with the singular warning, and only the valid guest is ready', () => {
    const rows = pasteRows(PLAN_CHECKS, US);
    expect(phoneOf(PLAN_CHECKS, 6)).toMatchObject({
      kind: 'numbers',
      sentence: 'This phone number cannot be used.',
    });
    expect(rows.find((one) => one.row === 7)?.issues).toEqual([]);
    expect(pastePeople(rows, {})).toBe(1);
    expect(pastePeople(rows, decidePart({}, 6, 'phone', 'empty'))).toBe(2);
    expect(pastePeople(rows, decidePart({}, 6, 'row', 'drop'))).toBe(1);
  });

  it('counts only the valid local number as similar after Add +1', () => {
    const rows = pasteRows(PLAN_CHECKS, US);
    expect(likePaste(rows, decidePart({}, 1, 'phone', 'code'), 1)).toEqual([2]);
    expect(pasteImport(rows, {}).on.problems.map((one) => one.row)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('still adds +234 to a Nigerian local number', () => {
    const row = pasteRows('Aunty Bisi 0803 111 2222\nDr Bello +44 7911 123456', NIGERIA)[0];
    expect(row?.issues[0]?.fixes[0]).toMatchObject({
      label: 'Add +234',
      done: 'Phone: +234 803 111 2222',
    });
  });

  it('puts both warnings, the pill and both actions in the chosen language on those rows only', () => {
    const rows = planInLang(pasteRows(PLAN_CHECKS, US), 'fr');
    const row = (at: number) => rows.find((one) => one.row === at);
    expect(row(4)?.issues[0]).toMatchObject({
      sentence: 'Aucun de ces numéros de téléphone ne peut être utilisé.',
      pill: 'Téléphone',
    });
    expect(row(4)?.drop).toBe('Écarter cette ligne');
    expect(row(6)?.issues[0]?.sentence).toBe('Ce numéro de téléphone ne peut pas être utilisé.');
    expect(row(6)?.issues[0]?.fixes.map((fix) => fix.label)).toEqual(['Laisser vide']);
    expect(row(1)?.drop).toBeUndefined();
  });
});

describe('the spreadsheet into a Nigerian organisation (sc-183965)', () => {
  it('offers Add +1 for the valid local row and no Add for the invalid one', () => {
    const on = planImport();
    const labels = (row: number) =>
      fixesOf(on.problems.find((one) => one.row === row) ?? on.problems[0]!).map(
        (fix) => fix.label,
      );
    expect(labels(6)).toEqual(['Add +1', 'Leave empty', 'Drop this row']);
    expect(labels(8)).toEqual(['Leave empty', 'Drop this row']);
    expect(labels(9)).toEqual(['Leave empty', 'Drop this row']);
    expect(on.problems.find((one) => one.row === 9)?.sentence).toBe(
      'This phone number cannot be used.',
    );
    expect(likeRows(on.problems, decide({}, 6, 'code'), 6)).toEqual([7]);
  });

  it('opens each state on Fix rows, the applied ones with Cara Diaz decided', () => {
    expect(importStart('fixPlanApplied').decisions).toEqual({ 6: 'code', 7: 'code' });
    expect(importStart('fixPlanApplied').said).toBe(IW.liked('Add +1', 1, 2));
    expect(importStart('pastePlanApplied').pasted?.decisions).toEqual({
      '1:phone': 'code',
      '2:phone': 'code',
    });
    const pt = planImport('pt').problems.find((one) => one.row === 9);
    expect(pt).toMatchObject({ pill: 'Telefone', drop: 'Excluir esta linha' });
    expect(pt?.sentence).toBe('Não é possível usar este número de telefone.');
  });
});
