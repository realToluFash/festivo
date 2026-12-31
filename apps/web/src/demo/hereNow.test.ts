import { describe, expect, it } from 'vitest';

import { type Arrival, hereNow, hereParty, letIn, trayWithout, withReplies } from './hereNow.ts';
import { freedParty, sampleTray } from './seating.ts';
import { freshUi } from './seatingSeed.ts';

const one = (name: string, party: string, more: Partial<Arrival> = {}): Arrival => ({
  name,
  at: '18:00',
  party,
  group: null,
  reply: 'coming',
  ...more,
});
const day = (...arrivals: Arrival[]) =>
  arrivals.reduce(letIn, {
    ...freshUi(),
    here: { arrivals: [], lang: 'en' as const, offline: false, live: null },
  });

describe('who is here now', () => {
  it('leaves out the seated, and is empty while nobody has a seat', () => {
    const ui = day(one('Ike Nwosu', 'ike'), one('Kemi Bassey', 'kemi'));
    expect(hereNow(ui).map(({ name }) => name)).toEqual(['Kemi Bassey']);

    const items = ui.plan.items.map((item) => ({ ...item, chairs: [] }));
    expect(hereNow({ ...ui, plan: { ...ui.plan, items } })).toEqual([]);
  });

  it('picks only the members of a party who are here and unseated', () => {
    const ui = day(one('Inês Duarte', 'ines'), one('Marta Silva', 'marta'));

    expect(hereParty(ui, 'Inês Duarte')?.companions).toEqual([]);
    expect(hereParty(ui, 'Rui Duarte')).toBeNull();
  });
});

describe('Without a seat after somebody here is seated', () => {
  it('keeps the rest of their party waiting', () => {
    const amaka = trayWithout(sampleTray(), ['Amaka Eze']).find(({ id }) => id === 'amaka');
    expect(amaka).toMatchObject({ behind: true, unnamed: 2 });

    const ines = trayWithout(sampleTray(), ['Rui Duarte']).find(({ id }) => id === 'ines');
    expect(ines?.companions).toEqual([]);
    expect(trayWithout(sampleTray(), ['Marta Silva']).some(({ id }) => id === 'marta')).toBe(false);
  });

  it('never gains a guest who replied Not coming, and keeps a walk-in’s No reply', () => {
    const ui = day(
      one('Tobi Adeoye', 'tobi', { reply: 'noReply', notComing: true }),
      one('Kemi Bassey', 'kemi', { reply: 'noReply' }),
    );
    const freed = withReplies({
      ...ui,
      tray: [freedParty('Tobi Adeoye'), freedParty('Kemi Bassey')],
    });

    expect(freed.tray).toMatchObject([{ name: 'Kemi Bassey', reply: 'noReply' }]);
  });
});
