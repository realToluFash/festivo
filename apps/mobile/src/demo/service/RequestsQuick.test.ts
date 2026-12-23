import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  EMPTY_FORM,
  EVENT_ASKED_LONG,
  type GuestRequest,
  type Kind,
  QUICK_LONGEST,
  add,
  openForm,
  quickChosen,
  quickName,
  quickShown,
  quickWords,
  requestSeed,
  takeQuick,
} from './RequestsModel.ts';

const at = (table: string, words: string, opened: string, kind: Kind = 'table'): GuestRequest => ({
  id: `${table}-${opened}`,
  table,
  section: null,
  seat: null,
  kind,
  words,
  opened,
  owner: null,
});

describe('quick words (sc-120206)', () => {
  it('needs the words asked at two different tables', () => {
    expect(quickWords([at('Table 2', 'Ice', '20:00'), at('Table 2', 'Ice', '20:05')])).toEqual([]);
    expect(quickWords([at('Table 2', 'Ice', '20:00'), at('Table 3', 'Ice', '20:05')])).toEqual([
      'Ice',
    ]);
  });

  it('reads only Something for the table', () => {
    for (const kind of ['plate', 'moment', 'other'] as const)
      expect(
        quickWords([at('Table 2', 'Ice', '20:00', kind), at('Table 3', 'Ice', '20:05', kind)]),
      ).toEqual([]);
  });

  it('trims and ignores case, showing the words as most recently typed', () => {
    expect(
      quickWords([at('Table 2', ' high chair ', '20:00'), at('Table 3', 'High Chair', '20:05')]),
    ).toEqual(['High Chair']);
  });

  it('puts the most asked first, then the most recent, and shows four at most', () => {
    const asked = [
      ...['Table 1', 'Table 2', 'Table 3'].map((t, i) => at(t, 'Napkins', `19:0${i}`)),
      at('Table 1', 'Ice', '19:10'),
      at('Table 2', 'Ice', '19:11'),
      at('Table 1', 'Bread', '19:20'),
      at('Table 2', 'Bread', '19:21'),
      at('Table 1', 'Lemon', '19:30'),
      at('Table 2', 'Lemon', '19:31'),
      at('Table 1', 'Salt', '19:40'),
      at('Table 2', 'Salt', '19:41'),
    ];
    expect(quickWords(asked)).toEqual(['Napkins', 'Salt', 'Lemon', 'Bread']);
  });

  it('takes words of 40 characters and leaves 41 out', () => {
    const forty = 'x'.repeat(QUICK_LONGEST);
    const fortyOne = 'y'.repeat(QUICK_LONGEST + 1);
    const asked = [forty, fortyOne].flatMap((w) => [
      at('Table 1', w, '19:00'),
      at('Table 2', w, '19:01'),
    ]);
    expect(quickWords(asked)).toEqual([forty]);
    expect(quickWords(EVENT_ASKED_LONG)).toHaveLength(4);
  });

  it('shows words only, named Use and the words', () => {
    const d = requestSeed('addQuick');
    expect(d.quick).toEqual([
      'Extra napkins',
      'Jug of water',
      'A cushion to raise the child in seat two',
      'High chair',
    ]);
    for (const q of d.quick ?? []) expect(q).not.toMatch(/\d|·/);
    expect(quickName('High chair')).toBe('Use High chair');
  });

  it('folds away for each other kind and comes back the same for Something for the table', () => {
    const quick = requestSeed('addQuick').quick;
    expect(quickShown(EMPTY_FORM, quick)).toEqual(quick);
    for (const kind of ['plate', 'moment', 'other'] as const)
      expect(quickShown({ ...EMPTY_FORM, kind }, quick)).toEqual([]);
    expect(quickShown({ ...EMPTY_FORM, kind: 'table' }, quick)).toEqual(quick);
  });

  it('has no row when the quick words cannot be read, or with no connection', () => {
    expect(requestSeed('addQuickUnread').quick).toBeNull();
    expect(quickShown(EMPTY_FORM, null)).toEqual([]);
    const offline = { ...requestSeed('addQuick'), form: null, online: false };
    expect(openForm(offline).quick).toBeNull();
    expect(openForm({ ...offline, online: true }).quick).toHaveLength(4);
  });

  it('leaves sc-4023’s form as it was when nothing was asked at two tables', () => {
    const d = openForm(requestSeed('untaken'));
    expect(d.form).toEqual(EMPTY_FORM);
    expect(d.quick).toEqual([]);
  });

  it('is a snapshot taken when Add request opens', () => {
    const d = requestSeed('addQuick');
    const later = {
      ...d,
      asked: [
        ...d.asked,
        at('Table 1', 'Toothpicks', '20:20'),
        at('Table 2', 'Toothpicks', '20:21'),
      ],
    };
    expect(openForm(later).quick).toEqual(d.quick);
  });

  it('sets the kind and the words on a tap', () => {
    const form = takeQuick({ ...EMPTY_FORM, words: 'something typed' }, 'High chair');
    expect(form).toEqual({ kind: 'table', who: 'table', dish: null, words: 'High chair' });
    expect(quickChosen(form, 'High chair')).toBe(true);
  });

  it('sends the words as edited after a tap, and the edit clears the chosen mark', () => {
    const d = requestSeed('addQuickTyped');
    expect(d.form != null && quickChosen(d.form, 'High chair')).toBe(false);
    const sent = add(d).d;
    expect(sent.list.at(-1)?.words).toBe('High chair and a bib');
    expect(sent.list.at(-1)?.kind).toBe('table');
  });

  it('keeps sc-4023’s refusals: words required and the offline refusal', () => {
    const blank = add({ ...requestSeed('addQuick'), form: { ...EMPTY_FORM, kind: 'table' } });
    expect(blank.wrong).toEqual(['words']);
    const off = add({ ...requestSeed('addQuickUsed'), online: false });
    expect(off.d.refused).toMatch(/Needs a connection to add a request/);
  });
});

describe('the quick-words row on the form (sc-120206)', () => {
  const form = readFileSync(join(__dirname, 'RequestsForm.tsx'), 'utf8');

  it('sits under What they asked for and above the Goes to line', () => {
    const words = form.indexOf('label="What they asked for"');
    const row = form.indexOf('label={QUICK_LABEL}');
    const route = form.indexOf('{routeLine(');
    expect(words).toBeGreaterThan(0);
    expect(row).toBeGreaterThan(words);
    expect(route).toBeGreaterThan(row);
  });

  it('only fills the form on a tap, and never sends', () => {
    const row = form.slice(form.indexOf('label={QUICK_LABEL}'), form.indexOf('{routeLine('));
    expect(row).toContain('onPress={() => set(takeQuick(form, q))}');
    expect(row).not.toMatch(/\b(add|send|apply)\(/);
  });

  it('uses the Choice buttons, named Use {words}, wrapping rather than truncating', () => {
    expect(form).toMatch(/<Choice\s+key=\{q\}[\s\S]*?name=\{quickName\(q\)\}[\s\S]*?role="button"/);
    expect(form).not.toMatch(/numberOfLines/);
    expect(form).toMatch(/word: \{ flexShrink: 1 \}/);
  });
});
