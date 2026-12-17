import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import {
  CARD_CJK_NAME,
  CARD_HANGUL_NAME,
  CARD_WORDS_NAME,
  LONG_TABLE_NAME,
  LONG_WORD_EVENT,
  rowsTaken,
} from './paperEvent.ts';
import { type Plan, samplePlan, sampleTray } from './seating.ts';
import { whoPages, whoSitsWhere } from './whoSitsWhere.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

function open(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
}

function names(sheet: HTMLElement): string[] {
  return within(sheet)
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent ?? '');
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Who sits where (sc-5031)', () => {
  it('lists everyone in a chair once, by full name, with where they sit', () => {
    const lines = whoSitsWhere(samplePlan(), sampleTray(), 'en');

    expect(lines).toHaveLength(84);
    expect(lines.map((line) => line.name)).toEqual(
      [...lines.map((line) => line.name)].sort(new Intl.Collator('en').compare),
    );
    expect(lines.find((line) => line.name === 'Ada Obi')).toEqual({
      name: 'Ada Obi',
      where: 'Table 4',
      section: 'Stage side',
      host: null,
    });
    expect(lines.find((line) => line.name === 'Yuki Tanaka')?.where).toBe('Row A, seat 2');
    expect(lines.find((line) => line.name === 'Grace Obi')).toMatchObject({
      where: 'By the door',
      section: '',
    });
    expect(lines.find((line) => line.name === 'Sofia Rossi')).toBeDefined();
  });

  it('breaks a page early for a name its estimate says wraps to three lines', () => {
    const long = { name: 'A'.repeat(120), where: 'Table 1', section: '', host: null };

    expect(whoPages([long, long, long], 7).map((page) => page.length)).toEqual([2, 1]);
  });

  it('ties an unnamed companion to their own party, not to a host of the same name', () => {
    const plan: Plan = { room: null, sections: [], items: [] };
    const taken = (who: string, party: string, unnamed?: true) => ({
      state: 'taken' as const,
      who,
      party,
      ...(unnamed && { unnamed }),
    });

    plan.items.push(
      {
        id: 't1',
        kind: 'round',
        name: 'Table 1',
        x: 0,
        y: 0,
        rot: 0,
        sec: null,
        chairs: [taken('Grace Obi', 'a'), taken('Guest of Grace Obi', 'a', true)],
      },
      {
        id: 't2',
        kind: 'round',
        name: 'Table 2',
        x: 0,
        y: 0,
        rot: 0,
        sec: null,
        chairs: [
          taken('Grace Obi', 'b'),
          taken('Guest of Ada Obi', 'c'),
          taken('Guest of Grace Obi', 'b', true),
        ],
      },
    );
    const parties = [
      { id: 'a', name: 'Grace Obi', companions: [], group: null, reply: 'coming' as const },
      { id: 'b', name: 'Grace Obi', companions: [], group: null, reply: 'coming' as const },
      { id: 'c', name: 'Guest of Ada Obi', companions: [], group: null, reply: 'coming' as const },
    ];

    expect(whoSitsWhere(plan, parties, 'en').map((line) => `${line.name}, ${line.where}`)).toEqual([
      'Grace Obi, Table 1',
      'Guest of Grace Obi, Table 1',
      'Grace Obi, Table 2',
      'Guest of Grace Obi, Table 2',
      'Guest of Ada Obi, Table 2',
    ]);
  });

  it('offers Who sits where as a PDF and names the file it downloaded', SLOW, async () => {
    open('print');
    const print = await screen.findByRole('dialog', { name: 'Print' }, WAIT);

    fireEvent.click(within(print).getByRole('button', { name: 'Who sits where, PDF' }));
    expect(within(print).getByText('Preparing Who sits where…')).toBeDefined();
    expect(
      await within(print).findByText(
        'Downloaded: Adaeze & Tunde’s wedding – Who sits where.pdf',
        {},
        WAIT,
      ),
    ).toBeDefined();
    open('printWhoPreparing');
    expect(await screen.findByText('Preparing Who sits where…', {}, WAIT)).toBeDefined();
  });

  it('prints page 1 with the head, the Seating summary’s count and the foot', SLOW, async () => {
    open('paperWho');
    const sheet = await screen.findByRole(
      'article',
      { name: /Who sits where, Page 1 of 3, A4/ },
      WAIT,
    );

    expect(within(sheet).getByRole('heading', { level: 1, name: 'Who sits where' })).toBeDefined();
    expect(within(sheet).getByText('83 of 95 seated')).toBeDefined();
    expect(within(sheet).getByText('Adaeze & Tunde’s wedding – Who sits where.pdf')).toBeDefined();
    expect(names(sheet)[0]).toBe('Abena Asante');
  });

  it('repeats the head on the last page, on US Letter too', SLOW, async () => {
    open('paperWhoEndLetter');
    const sheet = await screen.findByRole(
      'article',
      { name: /Who sits where, Page 3 of 3, US Letter/ },
      WAIT,
    );

    expect(within(sheet).getByText('83 of 95 seated')).toBeDefined();
    expect(names(sheet).at(-1)).toBe('Zoe Martin');
  });

  it('says nobody is seated on one page', SLOW, async () => {
    open('paperWhoNobody');
    const sheet = await screen.findByRole('article', { name: /Page 1 of 1, A4/ }, WAIT);

    expect(within(sheet).getByText('Nobody is seated yet.')).toBeDefined();
    expect(within(sheet).getByText('0 of 95 seated')).toBeDefined();
  });

  it('puts an unnamed companion after their host, or where the host would sort', SLOW, async () => {
    open('paperWhoGuests');
    await screen.findAllByRole('article', {}, WAIT);
    const all = screen.getAllByRole('article').flatMap(names);
    const kwame = all.indexOf('Kwame Mensah');

    expect(all[kwame + 1]).toBe('Guest of Kwame Mensah');
    expect(all.filter((name) => name === 'Guest of Amaka Eze')).toHaveLength(2);
    expect(all.indexOf('Amaka Eze')).toBe(-1);
    expect(
      all.slice(all.indexOf('Guest of Amaka Eze') - 1, all.indexOf('Guest of Amaka Eze') + 3),
    ).toEqual(['Ama Owusu', 'Guest of Amaka Eze', 'Guest of Amaka Eze', 'Amaka Nwosu']);
    const rows = document.querySelectorAll('tr[data-host="Amaka Eze"] td:first-of-type');

    expect([...rows].map((cell) => cell.textContent)).toEqual(['Row A, seat 5', 'Table 8']);
    expect(screen.getAllByText('87 of 95 seated').length).toBeGreaterThan(0);
  });
});

describe('A head with a one-word name and venue (sc-137985)', () => {
  const venue = `${LONG_WORD_EVENT.venue}, London`;

  it('takes the longest name and venue the event form accepts, each one word', () => {
    expect(LONG_WORD_EVENT.name).toHaveLength(120);
    expect(LONG_WORD_EVENT.venue).toHaveLength(120);
    expect(`${LONG_WORD_EVENT.name}${LONG_WORD_EVENT.venue}`).not.toMatch(/\s/);
    expect(`${LONG_WORD_EVENT.name}${LONG_WORD_EVENT.venue}`).not.toMatch(/[-/.]/);
  });

  it('estimates the rows a longer head and foot take, and none for the sample’s', () => {
    const short = { head: 'A short line', foot: 'A short file.pdf' };
    const longFoot = { head: short.head, foot: `${LONG_WORD_EVENT.name} – Who sits where.pdf` };

    expect(rowsTaken(short, short)).toBe(0);
    expect(
      rowsTaken({ ...short, head: `${LONG_WORD_EVENT.name} · ${venue}` }, short),
    ).toBeGreaterThan(0);
    expect(rowsTaken(longFoot, short)).toBeGreaterThan(0);
  });

  it.each([
    ['paperWhoLongWord', /Who sits where, Page 1 of 4, A4/],
    ['paperWhoLongWordEndLetter', /Who sits where, Page 4 of 4, US Letter/],
    ['paperListsLongWord', /Table lists, Page 1 of 3/],
    ['paperFloorLongWord', /Floor plan, A4/],
  ])('%s prints every character of the name and venue, and As of', SLOW, async (state, name) => {
    open(state);
    const sheet = await screen.findByRole('article', { name }, WAIT);
    const line = sheet.querySelector('.sp-head > div > p')?.textContent ?? '';

    expect(line).toContain(LONG_WORD_EVENT.name);
    expect(line).toContain(venue);
    expect(within(sheet).getByText(/^As of /)).toBeDefined();
  });

  it('keeps the count on every page and fits fewer rows under the taller head', SLOW, async () => {
    open('paperWhoLongWord');
    const sheet = await screen.findByRole('article', { name: /Page 1 of 4, A4/ }, WAIT);

    expect(within(sheet).getByText('83 of 95 seated')).toBeDefined();
    expect(names(sheet).length).toBeLessThan(31);
    expect(within(sheet).getByRole('columnheader', { name: 'Name' })).toBeDefined();
  });

  it('leaves the sample’s head as it was', SLOW, async () => {
    open('paperWho');
    const sheet = await screen.findByRole('article', { name: /Page 1 of 3, A4/ }, WAIT);

    expect(names(sheet)).toHaveLength(31);
    expect(within(sheet).queryByText(new RegExp(LONG_WORD_EVENT.name))).toBeNull();
  });
});

describe('A table card for an event named in one long word (sc-138040)', () => {
  it('takes the longest table name the form accepts, one word', () => {
    expect(LONG_TABLE_NAME).toHaveLength(30);
    expect(LONG_TABLE_NAME).not.toMatch(/\s/);
  });

  it.each([
    ['paperCardLongWord', 'Table 12', 'A4', 'Page 12 of 13'],
    ['paperCardLongWordLetter', 'Table 12', 'US Letter', 'Page 12 of 13'],
    ['paperCardLongWordName', LONG_TABLE_NAME, 'A4', 'Page 13 of 13'],
    ['paperCardLongWordNameLetter', LONG_TABLE_NAME, 'US Letter', 'Page 13 of 13'],
  ])(
    '%s prints the whole file name and As of, the page count apart',
    SLOW,
    async (state, table, size, page) => {
      open(state);
      const sheet = await screen.findByRole(
        'article',
        { name: `Table cards, ${table}, ${size}` },
        WAIT,
      );
      const file = sheet.querySelector('.sp-file')?.textContent ?? '';

      expect(file).toContain(`${LONG_WORD_EVENT.name} – Table cards.pdf`);
      expect(file).toMatch(/ · As of /);
      expect(file).not.toContain('…');
      expect(sheet.querySelector('.sp-card-page')?.textContent).toBe(page);
      expect(within(sheet).getAllByText(table)).toHaveLength(2);
    },
  );

  it('leaves the sample’s card as it was', SLOW, async () => {
    open('paperCard');
    const sheet = await screen.findByRole('article', { name: 'Table cards, Table 2, A4' }, WAIT);

    expect(sheet.querySelector('.sp-card-name.is-long')).toBeNull();
    expect(within(sheet).queryByText(new RegExp(LONG_WORD_EVENT.name))).toBeNull();
  });
});

describe('A table card whose name cannot print whole at 72 pt (sc-134110)', () => {
  it.each([
    ['paperCardCjk', CARD_CJK_NAME, 'A4', 'sp-card-name is-64'],
    ['paperCardCjkLetter', CARD_CJK_NAME, 'US Letter', 'sp-card-name is-64'],
    ['paperCardHangul', CARD_HANGUL_NAME, 'A4', 'sp-card-name is-long'],
    ['paperCardHangulLetter', CARD_HANGUL_NAME, 'US Letter', 'sp-card-name is-long'],
    ['paperCardWords', CARD_WORDS_NAME, 'A4', 'sp-card-name is-long'],
    ['paperCardWordsLetter', CARD_WORDS_NAME, 'US Letter', 'sp-card-name is-long'],
    ['paperCardTop', 'Top table', 'A4', 'sp-card-name'],
    ['paperCardTopLetter', 'Top table', 'US Letter', 'sp-card-name'],
  ])(
    '%s prints the whole name on both halves at its size',
    SLOW,
    async (state, name, size, size_) => {
      open(state);
      const sheet = await screen.findByRole(
        'article',
        { name: `Table cards, ${name}, ${size}` },
        WAIT,
      );
      const halves = within(sheet).getAllByText(name);

      expect(halves).toHaveLength(2);
      for (const half of halves) expect(half.className).toBe(size_);
      expect(within(sheet).queryByText(/…/)).toBeNull();
    },
  );
});
