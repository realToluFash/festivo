import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { needsSummary } from '../../kit/eventNeeds.ts';
import { eventStateOf } from '../events/EventsModel.ts';
import { CLOCKS, sampleEvent } from '../events/EventsSample.ts';
import { needRows, readerOf } from '../events/NeedsYouModel.ts';
import { shareStateOf } from '../shareTables/shareTables.ts';
import {
  type Answer,
  KITCHEN_SHEET_BOARDS,
  type Kitchen,
  type KitchenAction,
  type KitchenState,
  canGive,
  copyLine,
  dueDay,
  isKitchenRow,
  kitchenAreaOf,
  kitchenMilestones,
  kitchenOf,
  kitchenStateOf,
  nothingLine,
  reduceKitchen,
  verbOf,
} from './kitchenSheet.ts';
import { kitchenWords } from './kitchenWords.ts';

const i18n = createInstance();
void i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});

const AT = CLOCKS.reader;
const ZONE = 'Europe/London';
const run = (s: Kitchen, ...actions: KitchenAction[]) => actions.reduce(reduceKitchen, s);
const press = (s: Kitchen) => run(s, { type: 'press' }, { type: 'answered', at: AT });
const check = (s: Kitchen) => run(s, { type: 'checked', at: AT });
const asked = (change: Partial<Kitchen> = {}, ...answers: Answer[]): Kitchen => ({
  ...kitchenOf('kitchenConfirm'),
  answers,
  ...change,
});

describe('giving final numbers', () => {
  it('records one copy, clears the milestone and opens sharing', () => {
    const given = press(asked({ copies: kitchenOf('kitchenCopies').copies }));

    expect(given).toMatchObject({ asking: false, attempt: 'given', owed: null, sharing: true });
    expect(given.copies.map((copy) => copy.by)).toEqual([
      'Folake Adeyemi',
      'Ana Souza',
      'Folake Adeyemi',
    ]);
    expect(run(given, { type: 'closeSharing' }).copies).toBe(given.copies);
  });

  it('changes nothing on Cancel', () => {
    const before = asked();
    expect(run(before, { type: 'keep' })).toEqual({ ...before, asking: false });
  });

  it('is locked while the PDF is made: no second press and no way out', () => {
    const making = run(asked(), { type: 'press' });
    for (const type of ['press', 'keep', 'ask'] as const)
      expect(run(making, { type })).toBe(making);
  });

  it('keeps the question and the copies on a confirmed failure, then tries again', () => {
    const failed = press(asked({}, 'failed'));
    expect(failed).toMatchObject({ asking: true, attempt: 'failed', owed: 'numbers', copies: [] });
    expect(verbOf(failed)).toBe('tryAgain');
    expect(press(failed).copies).toHaveLength(1);
  });

  it('is not there for a member who only reads the menu', () => {
    const reads = kitchenOf('kitchenReadOnly');
    expect(canGive(reads)).toBe(false);
    expect(run(reads, { type: 'ask' })).toBe(reads);
  });
});

describe('a lost answer', () => {
  it('finds this press’s copy and does not open sharing', () => {
    const lost = press(asked({}, 'lost'));
    expect(lost.attempt).toBe('checking');
    expect(verbOf(lost)).toBeNull();
    expect(check(lost)).toMatchObject({ attempt: 'given', asking: false, sharing: false });
    expect(check(lost).copies).toHaveLength(1);
  });

  it('is final when nothing was saved: the late answer adds nothing and the retry adds one', () => {
    const nothing = check(press(asked({ finds: 'nothing' }, 'lost')));
    expect(nothing).toMatchObject({ attempt: 'nothing', asking: true, owed: 'numbers' });
    expect(run(nothing, { type: 'answered', at: AT })).toBe(nothing);
    expect(press(nothing).copies).toHaveLength(1);
  });

  it('names another session’s copy without calling it this one', () => {
    const other = check(press(asked({ finds: 'other' }, 'lost')));
    expect(other).toMatchObject({ attempt: 'nothing', owed: null });
    expect(nothingLine(other, 'en', 'en-US', ZONE)).toBe(
      'This copy was not saved. Another copy was given to the kitchen on Tuesday, Nov 3 at 09:39 by Ana Souza.',
    );
    expect(press(other).copies).toHaveLength(2);
  });

  it('goes with the host to the page, where only a check settles it', () => {
    const unknown = check(press(asked({ checksLost: 1 }, 'lost')));
    expect(verbOf(unknown)).toBe('checkAgain');

    const page = run(unknown, { type: 'keep' });
    expect(page).toMatchObject({ asking: false, attempt: 'unknown' });
    expect(canGive(page)).toBe(false);
    for (const type of ['ask', 'press'] as const) expect(run(page, { type })).toBe(page);

    const back = run(page, { type: 'leave' }, { type: 'enter', from: 'menu' });
    expect(back.attempt).toBe('unknown');
    expect(check(run(back, { type: 'check' }))).toMatchObject({ attempt: 'given' });
  });

  it('keeps checking when closed, and turns Give final numbers… back on when nothing was saved', () => {
    const closed = run(press(asked({ finds: 'nothing' }, 'lost')), { type: 'keep' });
    expect(closed).toMatchObject({ asking: false, attempt: 'checking' });
    expect(canGive(closed)).toBe(false);
    expect(canGive(check(closed))).toBe(true);
  });
});

describe('offline', () => {
  it('leaves a press unknown, sends nothing on reconnecting, and only a check resolves it', () => {
    const unknown = check(press(asked({ offline: true })));
    expect(unknown.attempt).toBe('unknown');

    const online = run(unknown, { type: 'reconnect' });
    expect(online).toEqual({ ...unknown, offline: false });
    expect(check(run(online, { type: 'check' }))).toMatchObject({ attempt: 'nothing', copies: [] });
  });

  it('fails both downloads and records nothing', () => {
    const s = kitchenOf('kitchenOffline');
    expect(run(s, { type: 'download' }, { type: 'downloaded' }).download).toBe('failed');
    expect(
      run(s, { type: 'downloadCopy', id: 'ana' }, { type: 'copyDownloaded' }).copyDownload,
    ).toEqual({ id: 'ana', stage: 'failed' });
  });
});

describe('the page', () => {
  it('downloads without recording', () => {
    const s = kitchenOf('kitchenNoCopies');
    expect(run(s, { type: 'download' }, { type: 'downloaded' })).toEqual({ ...s, sharing: true });
  });

  it('gives nothing until it has loaded', () => {
    const failed = kitchenOf('kitchenLoadFailed');
    expect(canGive(failed)).toBe(false);
    expect(canGive(run(failed, { type: 'reload' }))).toBe(false);
    expect(canGive(run(failed, { type: 'reload' }, { type: 'loaded' }))).toBe(true);
  });

  it('drops a settled line on coming back', () => {
    const s = kitchenOf('kitchenLeftSavedNothingOther');
    expect(run(s, { type: 'leave' }, { type: 'enter', from: 'overview' })).toMatchObject({
      attempt: 'none',
      other: null,
    });
  });

  it('writes the date and the copies as the web does, in each language', () => {
    const [ana] = kitchenOf('kitchenCopies').copies;
    if (ana == null) throw new Error('Two copies.');
    expect(dueDay('2026-11-04', 'en-US')).toBe('Wed, Nov 4');
    expect(copyLine(ana, 'en', 'en-US', ZONE)).toBe(
      'Given to the kitchen on Monday, Nov 2 at 17:00 by Ana Souza',
    );
    expect(copyLine(ana, 'fr', 'fr', ZONE)).toBe(
      'Donnés à la cuisine le lundi 2 nov. à 17:00 par Ana Souza',
    );
    expect(kitchenWords('pt').checking).toBe(kitchenWords('en').checking);
  });
});

describe('Needs you', () => {
  const rows = (state: KitchenState, id = 'evt-wed-4', manages = true) => {
    const event = sampleEvent(id);
    if (event == null) throw new Error(`The sample has ${id}.`);

    return needRows(
      kitchenMilestones(kitchenOf(state), event),
      readerOf(manages ? null : 'needsYouReadOnly'),
      new Date(AT),
      event.timeZone,
      'en-US',
      i18n.t,
    ).map(({ title, due, late }) => [title, due, late]);
  };

  it.each([
    ['kitchenOverviewDue', 'Give final numbers to the kitchen', 'Due tomorrow', false],
    ['kitchenOverviewOverdue', 'Give final numbers to the kitchen', '1 day overdue', true],
    ['kitchenOverviewChanges', 'Give the changes to the kitchen', 'Due tomorrow', false],
    ['kitchenOverviewChangesNoDate', 'Give the changes to the kitchen', 'Due Thu, Nov 5', false],
  ] as const)('%s reads its title and due words', (state, title, due, late) => {
    expect(rows(state)).toEqual([[title, due, late]]);
  });

  it('has no kitchen row with nothing due, after a copy, or for a member who only reads', () => {
    expect(rows('kitchenOverviewNoMilestone')).toEqual([]);
    expect(rows('kitchenSharingClosed')).toEqual([]);
    expect(rows('kitchenOverviewReadOnly', 'evt-wed-4', false)).toEqual([]);
  });

  it('gives the second event its own date', () => {
    expect(rows('kitchenSecondEvent', 'evt-ireti-2')).toEqual([
      ['Give final numbers to the kitchen', 'Due Fri, Nov 6', false],
    ]);
  });
});

describe('the wiring', () => {
  const read = (file: string) => readFileSync(join('src', 'demo', file), 'utf8');

  it('announces the outcome from the card, which stays mounted while the question is open', () => {
    const sheet = read('kitchenSheet/KitchenSheet.tsx');
    const card = sheet.slice(
      sheet.indexOf('function FinalNumbers('),
      sheet.indexOf('function Status('),
    );
    expect(card).toContain(
      'const status = s.asking ? null : statusWords(s, lang, locale, event.timeZone);',
    );
    expect(card).toContain('useReadOut(status, { quietAtMount: true });');
  });

  it('leaves Needs you to the app’s own card, with its all-clear line, when no row is the kitchen’s', () => {
    expect(isKitchenRow({ key: 'menu|2026-11-04T23:59:00Z|Give final numbers' })).toBe(true);
    expect(isKitchenRow({ key: 'budget|2026-11-04T23:59:00Z|Pay the band' })).toBe(false);
    expect(needsSummary(0, 'loaded', null, i18n.t).allClear).toBe(true);
    expect(read('events/EventPage.tsx')).toMatch(
      /const needsYou =\s+kitchen != null && needs\.some\(isKitchenRow\) \? \(\s+<NeedsCard/,
    );
  });

  it('takes Android’s Back as the page’s own, once system sharing is closed', () => {
    expect(read('events/EventPage.tsx').replace(/\s+/g, ' ')).toContain(
      "useSystemBack(at === 'menu' && sheet.s.open != null, () => { if (sheet.s.sharing) sheet.go({ type: 'closeSharing' }); else backFromSheet(); });",
    );
  });
});

describe('the state links', () => {
  it('are no other state’s name, and each opens where it says', () => {
    for (const { state, href } of KITCHEN_SHEET_BOARDS) {
      expect(kitchenStateOf(state)).toBe(state);
      expect([eventStateOf(state), shareStateOf(state)]).toEqual([null, null]);
      expect(href.includes('area=menu')).toBe(
        !state.startsWith('kitchenOverview') && state !== 'kitchenSecondEvent',
      );
      expect(kitchenAreaOf(state)).toBe(href.includes('area=menu') ? 'menu' : null);
      expect(kitchenOf(state).open != null).toBe(
        href.includes('area=menu') && !state.startsWith('kitchenMenu'),
      );
    }
    expect(kitchenStateOf('menu')).toBeNull();
    expect(kitchenAreaOf(null)).toBeNull();
  });
});
