import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';
import { KSW, sheetAt, sheetOf, sheetStart, summaryLine, worldOf } from './kitchenSheet.ts';
import { courseFigures, menuFigures, shownCourses } from './seePicks.ts';

const roomOf = (rows: readonly { kind: string; count: number }[]) =>
  rows
    .filter((row) => row.kind !== 'variant' && row.kind !== 'side')
    .reduce((n, row) => n + row.count, 0);

describe('sc-3911’s kitchen sheet, from See picks’ figures', () => {
  it.each(['open', 'closed', 'noAllergies'] as const)(
    'counts each dish and variant as See picks does, %s',
    (state) => {
      const world = worldOf(state);
      const sheet = sheetOf(world);
      const picks = menuFigures(world);

      for (const course of sheet.courses)
        for (const row of course.rows)
          if (row.kind === 'dish' || row.kind === 'variant')
            expect(row.count, row.name).toBe(picks.get(row.id)?.count);
    },
  );

  it.each(['open', 'closed'] as const)('adds each course up to the room, %s', (state) => {
    const sheet = sheetOf(worldOf(state));

    for (const course of sheet.courses) expect(roomOf(course.rows)).toBe(course.room);
    expect(sheet.coming).toBe(48);
  });

  it('lists the people with allergies by name, each course in order', () => {
    const world = worldOf('open');
    const sheet = sheetOf(world);
    const names = sheet.allergic.map((one) => one.name);

    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
    expect(names).toContain('Kwame Asante');
    expect(sheet.allergic.find((one) => one.name === 'Kwame Asante')?.allergens).toBe(
      'Peanuts, Celery',
    );
    for (const person of sheet.allergic)
      expect(person.cells).toHaveLength(shownCourses(world).length);
  });

  it('says not chosen yet before the close, and never given the default after it', () => {
    const before = sheetOf(worldOf('open')).courses.flatMap((one) => one.rows);
    const after = sheetOf(worldOf('closed'));

    expect(before.some((row) => row.kind === 'none' && row.name.endsWith('not chosen yet'))).toBe(
      true,
    );
    const main = after.courses.find((one) => one.course.id === 'k2');
    expect(main?.rows.find((row) => row.kind === 'none')?.name).toMatch(
      /never given the default$/u,
    );
    expect(main?.given).toMatch(
      /given the default, .*, when picks closed\. They are in its count\.$/u,
    );
    expect(after.allergic.some((one) => one.cells.some((cell) => cell.kind === 'never'))).toBe(
      true,
    );
  });

  it('counts the never given as See picks does after the close', () => {
    const world = worldOf('closed');
    const sheet = sheetOf(world);

    for (const course of shownCourses(world)) {
      const none = sheet.courses
        .find((one) => one.course.id === course.id)
        ?.rows.find((row) => row.kind === 'none');
      expect(none?.count ?? 0).toBe(courseFigures(world, course).none);
    }
  });

  it('lists the people a diet alone kept from the default after the close, outside the allergy counts', () => {
    const before = sheetOf(worldOf('open'));
    const after = sheetOf(worldOf('closed'));
    const dietOnly = after.allergic.filter((one) => !one.allergy);

    expect(before.allergic.every((one) => one.allergy)).toBe(true);
    expect(dietOnly.map((one) => [one.name, one.allergens])).toEqual([
      ['Bea Mensah', 'No allergy · Vegetarian'],
      ['Nadia Petrova', 'No allergy · No garlic (other)'],
    ]);
    for (const person of dietOnly)
      expect(person.cells.some((cell) => cell.kind === 'never')).toBe(true);
    expect(after.dietCounts.map(([name]) => name)).toContain('Other diet');
    expect(after.dietCounts.map(([name]) => name)).not.toContain('No garlic (other)');
    expect(after.withAllergies).toBe(before.withAllergies);
    expect(summaryLine(after)).toBe(summaryLine(before));
    expect(after.allergic.map((one) => one.name)).toEqual(
      after.allergic.map((one) => one.name).sort((a, b) => a.localeCompare(b, 'en')),
    );
  });

  it('still lists them when nobody has an allergy', () => {
    const sheet = sheetOf(worldOf('closedNoAllergies'));

    expect(sheet.withAllergies).toBe(0);
    expect(summaryLine(sheet)).toContain('0 people with allergies');
    expect(sheet.allergyCounts).toEqual([]);
    expect(sheet.allergic.map((one) => one.name)).toEqual(['Bea Mensah', 'Nadia Petrova']);
  });

  it('has no allergies to list when none are recorded', () => {
    const sheet = sheetOf(worldOf('noAllergies'));

    expect(sheet.allergic).toEqual([]);
    expect(sheet.allergyCounts).toEqual([]);
  });

  it('reads its state, access, paper and menu from the link', () => {
    const start = sheetStart(
      new URL(`https://x${sheetAt('closed', 'counts', 'letter', 'moved')}`).searchParams,
    );

    expect(start).toEqual({ state: 'closed', access: 'counts', paper: 'letter', menu: 'moved' });
    expect(sheetStart(new URLSearchParams('state=nope&menu=nope'))).toEqual({
      state: 'open',
      access: 'manage',
      paper: null,
      menu: 'plain',
    });
    expect(KSW.namesNeed).toBe('Names need Guests manage.');
  });
});

describe('the demo kitchen sheet’s failed block (sc-116272)', () => {
  const SHEET = stylesheet(import.meta.dirname, 'kitchenSheet.css');

  it('keeps the line to its own width, so no empty band sits before Try again', () => {
    expect(cssRule('.ks-failed p', SHEET)).toContain('flex: 0 1 auto;');
  });
});
