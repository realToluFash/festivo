import { describe, expect, it } from 'vitest';

import { viewerOf } from './budgetSample.ts';
import {
  PLAIN_SERVER,
  SAVED_TEMPLATES,
  TEMPLATE_LIST_PAGES,
  TEMPLATE_LIST_STATES,
  answerTo,
  mayChange,
  renameCheck,
  seesLeadLine,
  startOf,
  templateLine,
} from './templateList.ts';

const [london, summer, lisbon] = SAVED_TEMPLATES;

describe('who may change a template (sc-2016)', () => {
  it('lets an Owner or Admin change any, and a Lead only the ones they saved', () => {
    if (london == null || summer == null || lisbon == null) throw new Error('three samples');

    for (const one of SAVED_TEMPLATES) {
      expect(mayChange(viewerOf('folake'), one)).toBe(true);
      expect(mayChange(viewerOf('julien'), one)).toBe(true);
    }
    expect(mayChange(viewerOf('ana'), london)).toBe(true);
    expect(mayChange(viewerOf('ana'), summer)).toBe(false);
    expect(mayChange(viewerOf('ana'), lisbon)).toBe(false);
    expect(mayChange(viewerOf('kemi'), london)).toBe(false);
  });

  it('gives the line above the list to someone who is not an Owner or Admin', () => {
    expect(seesLeadLine(viewerOf('folake'))).toBe(false);
    expect(seesLeadLine(viewerOf('ana'))).toBe(true);
  });

  it('gives the cost count as a plural and the ISO code', () => {
    expect(SAVED_TEMPLATES.map(templateLine)).toEqual([
      '9 costs, in GBP',
      '8 costs, in GBP',
      '11 costs, in EUR',
    ]);
    expect(templateLine({ id: 'x', name: 'x', costs: 1, currency: 'GBP', savedBy: null })).toBe(
      '1 cost, in GBP',
    );
  });
});

describe('a rename’s name (sc-96’s rule, unchanged)', () => {
  it('trims, requires, and stops at 80 characters before sending', () => {
    expect(renameCheck('   ', 'Wedding, London')).toBe('blank');
    expect(renameCheck('x'.repeat(81), 'Wedding, London')).toBe('long');
    expect(renameCheck(` ${'x'.repeat(80)} `, 'Wedding, London')).toBeNull();
  });

  it('closes on its own name unchanged, and saves it in another case', () => {
    expect(renameCheck(' Wedding, London ', 'Wedding, London')).toBe('unchanged');
    expect(renameCheck('wedding, london', 'Wedding, London')).toBeNull();
    expect(answerTo(PLAIN_SERVER, SAVED_TEMPLATES, 'london', 'wedding, london')).toBe('ok');
  });

  it('is taken by another template’s name, ignoring case', () => {
    expect(answerTo(PLAIN_SERVER, SAVED_TEMPLATES, 'london', 'SUMMER PARTY')).toBe('taken');
  });
});

describe('what the server answers after the page loaded', () => {
  it('reads the event gone before a deleted template, and a 403 before another refusal', () => {
    const server = {
      gone: ['summer'],
      forbidden: ['lisbon'],
      eventGone: false,
      refusal: 'The organisation’s plan does not include this.',
    };

    expect(answerTo(server, SAVED_TEMPLATES, 'summer')).toBe('gone');
    expect(answerTo(server, SAVED_TEMPLATES, 'lisbon')).toBe('forbidden');
    expect(answerTo(server, SAVED_TEMPLATES, 'london')).toBe('refused');
    expect(answerTo({ ...server, eventGone: true }, SAVED_TEMPLATES, 'summer')).toBe('eventGone');
  });
});

describe('the states', () => {
  it('links every state from the demo’s home', () => {
    const linked = TEMPLATE_LIST_PAGES.flatMap((group) =>
      group.states.map((one) => new URLSearchParams(one.to.split('?')[1]).get('state')),
    );

    for (const state of TEMPLATE_LIST_STATES) expect(linked).toContain(state);
    expect(linked).toContain('start_deleted');
  });

  it('opens each dialog on Wedding, London, and the deleted ones without it', () => {
    expect(startOf('rename').opened).toEqual({ kind: 'rename', id: 'london' });
    expect(startOf('delete_offline').failed).toBe('offline');
    expect(startOf('deleted').templates.map((one) => one.id)).toEqual(['summer', 'lisbon']);
    expect(startOf('deleted_last').templates).toEqual([]);
  });
});
