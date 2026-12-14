import { describe, expect, it } from 'vitest';

import { AUTO_BOARDS } from './AutomaticBoards.ts';
import { press, pressPaid, rowOf, seed } from './AutomaticModel.ts';
import {
  BEFORE_COMING,
  BEFORE_SENT_STATES,
  PARTIAL_CREDITS,
  beforeSentOf,
  costOf,
} from './BeforeSent.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import { MESSAGES_STATES, sectionsOf, startOf } from './MessagesModel.ts';

const linesOf = (kind: Parameters<typeof beforeSentOf>[0]) =>
  Object.fromEntries(
    beforeSentOf(kind).groups.flatMap((group) =>
      group.people.map((person) => [person.name, person.lines.map((line) => line.word)]),
    ),
  );

const underOf = (kind: Parameters<typeof beforeSentOf>[0]) =>
  beforeSentOf(kind).groups.flatMap((group) =>
    group.people.flatMap((person) => person.lines.flatMap((line) => line.under ?? [])),
  );

const headings = (kind: Parameters<typeof beforeSentOf>[0]) =>
  beforeSentOf(kind).groups.map((group) => `${group.word} · ${group.people.length}`);

describe('the Before you come row’s second switch (sc-4329)', () => {
  it('turns Also by SMS and WhatsApp on and off with no confirm, saying only which', () => {
    const live = seed('live');
    expect(rowOf(live, 'before').paid).toEqual({
      name: 'Also by SMS and WhatsApp',
      on: false,
      live: true,
      credits: 'About 56 credits',
    });
    expect(rowOf(live, 'before').next).toBe('Next on Friday, Dec 18, to 9 guests as things stand.');

    const on = pressPaid(live);
    expect(on.confirm).toBeNull();
    expect(on.said).toBe('Also by SMS and WhatsApp is on.');
    expect(rowOf(on, 'before').paid?.on).toBe(true);
    expect(rowOf(on, 'before').paid?.credits).toBe('About 56 credits');
    expect(rowOf(on, 'before').next).toBe('Next on Friday, Dec 18, to 12 guests as things stand.');

    const off = pressPaid(on);
    expect(off.confirm).toBeNull();
    expect(off.said).toBe('Also by SMS and WhatsApp is off.');
    expect(rowOf(off, 'before').paid?.on).toBe(false);
  });

  it('starts on in bycPaidOn, and its main switch then asks for all 12', () => {
    const s = seed('bycPaidOn');
    expect(rowOf(s, 'before').paid?.on).toBe(true);
    expect(press(s, 'before').confirm).toBe('before');
  });

  it('hides the second switch while Before you come is off, and keeps its value for when it is back', () => {
    const on = pressPaid(seed('live'));
    const off = { ...on, on: { ...on.on, before: false } };
    expect(rowOf(off, 'before').paid).toBeNull();
    expect(rowOf({ ...off, on: on.on }, 'before').paid?.on).toBe(true);
    expect(rowOf(seed('draft'), 'before').paid).toBeNull();
  });

  it('cannot be pressed while the event is a draft', () => {
    const draft = seed('draft');
    expect(pressPaid(draft)).toBe(draft);
  });

  it('reads Sent on in alreadyGone in the Next line’s place, the second switch off with what the no-email guests would add', () => {
    const row = rowOf(seed('alreadyGone'), 'before');
    expect(row.next).toBeNull();
    expect(row.gone).toBe('Sent on Friday, Dec 18, to 10 guests.');
    expect(row.paid).toMatchObject({ on: false, credits: 'About 34 credits' });
  });

  it('reads Sent on to 13 in alreadyGonePaid, the second switch on with no figure', () => {
    const row = rowOf(seed('alreadyGonePaid'), 'before');
    expect(row.next).toBeNull();
    expect(row.gone).toBe('Sent on Friday, Dec 18, to 13 guests.');
    expect(row.paid).toMatchObject({ on: true, credits: null });
  });

  it('turns off at once in alreadyGone and beforeNobody, nothing left waiting', () => {
    for (const name of ['alreadyGone', 'beforeNobody'] as const) {
      const s = seed(name);
      const off = press(s, 'before');
      expect(off.confirm).toBeNull();
      expect(off.on.before).toBe(false);
      expect(off.said).toBe('Before you come is off.');
    }
    expect(rowOf(seed('beforeNobody'), 'before').next).toBe(
      'Next on Friday, Dec 18, to nobody as things stand.',
    );
    expect(rowOf(seed('beforeNobody'), 'before').paid?.credits).toBe('About 12 credits');
  });

  it('lists every card state in the demo, the four new ones among them', () => {
    const hrefs = AUTO_BOARDS.map((board) => board.href);
    for (const name of [
      'bycEmailOnly',
      'bycPaidOn',
      'alreadyGone',
      'alreadyGonePaid',
      'beforeNobody',
    ])
      expect(hrefs).toContain(`/demo/automatic-messages?state=${name}`);
  });
});

describe('Who it reached for Before you come (sc-4329)', () => {
  it('is its own row in Done, Automatic · Before you come, on Dec 18', () => {
    for (const state of BEFORE_SENT_STATES) {
      const m = startOf(state, true);
      expect(m.open).toEqual({ kind: 'reached', of: 'before' });
      expect(sectionsOf(m).done.some((id) => id.kind === 'many' && id.key === 'auto')).toBe(true);
    }
    const held = beforeSentOf('held');
    expect(held.title).toBe('Automatic · Before you come');
    expect(held.head).toBe('Email, SMS and WhatsApp · Fri, Dec 18, 10:00');
    expect(held.line).toBe('Email, SMS and WhatsApp · Reached 9 of 12');
    expect(held.row).toBe('Dec 18');
    expect(held.when).toBe(
      'To guests who are coming, the day before the event. Anyone who says they are coming after that gets it too, before the event starts.',
    );
    expect(beforeSentOf('emailOnly').head).toBe('Email · Fri, Dec 18, 10:00');
  });

  it('is listed in the demo, each with what it shows', () => {
    expect(MESSAGES_STATES).toEqual(expect.arrayContaining([...BEFORE_SENT_STATES]));
    const boards = MESSAGES_BOARDS.filter((board) =>
      BEFORE_SENT_STATES.some((state) => board.state === state),
    );
    expect(boards).toHaveLength(4);
    for (const board of boards) expect(board.what.length).toBeGreaterThan(0);
  });

  it('holds the SMS and WhatsApp with no credits left', () => {
    const sent = beforeSentOf('held');
    expect(sent.sum).toBe('Reached 9 of 12 · 3 held');
    expect(headings('held')).toEqual(['Held · 3', 'Reached · 9']);
    expect(sent.groups[0]?.people.map((p) => p.name)).toEqual([
      'Chidi Okeke',
      'Joaquín Ruiz',
      'Mei Lin Chen',
    ]);
    const lines = linesOf('held');
    expect(lines['Kwame Mensah']).toEqual(['Email · Delivered', 'SMS · Held']);
    expect(lines['Lucía Ortega']).toEqual(['Email · Delivered', 'WhatsApp · Held']);
    expect(lines['Joaquín Ruiz']).toEqual(['SMS · Held']);
    expect(lines['Chidi Okeke']).toEqual(['WhatsApp · Held']);
    expect(lines['Abena Mensah']).toEqual(['Email · Delivered']);
    expect(underOf('held')).toEqual(
      Array(5).fill(
        'No credits left. It goes once you add credits, if that is before the event starts.',
      ),
    );
    expect(sent.inset).toEqual({
      kind: 'held',
      word: 'Held',
      line: 'No credits left. It goes once you add credits, if that is before the event starts.',
    });
  });

  it('says Not sent: too late once the event started, charging nothing', () => {
    const sent = beforeSentOf('tooLate');
    expect(sent.sum).toBe('Reached 9 of 12 · 3 not sent');
    expect(headings('tooLate')).toEqual(['Not sent · 3', 'Reached · 9']);
    expect(linesOf('tooLate')['Mei Lin Chen']).toEqual(['SMS · Not sent: too late']);
    expect(linesOf('tooLate')['Lucía Ortega']).toEqual([
      'Email · Delivered',
      'WhatsApp · Not sent: too late',
    ]);
    expect(new Set(underOf('tooLate'))).toEqual(
      new Set(['No credits left when the event started. It was not charged.']),
    );
    expect(sent.inset).toMatchObject({ kind: 'tooLate', word: 'Not sent: too late' });
  });

  it('by email only, has no SMS or WhatsApp line, and the three with no email are not reached', () => {
    const sent = beforeSentOf('emailOnly');
    expect(sent.sum).toBe('Reached 9 of 12 · 3 with no email address');
    expect(headings('emailOnly')).toEqual(['No email address · 3', 'Reached · 9']);
    const lines = linesOf('emailOnly');
    expect(lines['Kwame Mensah']).toEqual(['Email · Delivered']);
    expect(lines['Joaquín Ruiz']).toEqual(['Not reached']);
    expect(sent.groups[0]?.people[0]?.lines[0]?.reason).toBe('No email address');
    expect(Object.values(lines).flat().join(' ')).not.toMatch(/SMS|WhatsApp/u);
    expect(sent.inset).toBeNull();
  });

  it('spends the 34 credits on the phone-only guests first, then holds the rest', () => {
    const phoneOnly = BEFORE_COMING.filter((one) => !one.email);
    expect(phoneOnly.reduce((sum, one) => sum + (one.phone ? costOf(one.phone) : 0), 0)).toBe(
      PARTIAL_CREDITS,
    );
    const sent = beforeSentOf('partial');
    expect(sent.sum).toBe('Reached 12 of 12');
    expect(headings('partial')).toEqual(['Reached · 12']);
    const lines = linesOf('partial');
    expect(lines['Joaquín Ruiz']).toEqual(['SMS · Delivered']);
    expect(lines['Chidi Okeke']).toEqual(['WhatsApp · Delivered']);
    expect(lines['Mei Lin Chen']).toEqual(['SMS · Delivered']);
    expect(lines['Kwame Mensah']).toEqual(['Email · Delivered', 'SMS · Held']);
    expect(lines['Lucía Ortega']).toEqual(['Email · Delivered', 'WhatsApp · Held']);
    expect(sent.inset?.kind).toBe('held');
  });

  it('counts every guest once in the bar', () => {
    for (const kind of ['held', 'tooLate', 'emailOnly', 'partial'] as const) {
      const sent = beforeSentOf(kind);
      expect(sent.parts.reduce((sum, part) => sum + part.count, 0)).toBe(12);
      expect(sent.groups.reduce((sum, group) => sum + group.people.length, 0)).toBe(12);
    }
  });
});
