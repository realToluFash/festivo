// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONTROL_TEXT_SIZE } from '../../layout/textSize.ts';
import type { LayerBody } from '../addingGuests/AddingGuestsLayer.tsx';
import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import type { GuestListPage } from '../guestList/GuestListScreen.tsx';
import { LONG_LIST } from '../guestList/longList.ts';
import { GuestPageFrom } from '../guestPage/GuestPageScreen.tsx';
import { guestsIn, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { STARTS, STATE_KEYS, type StateKey } from './editGuestStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/GuestInvitation.tsx', () => ({ MarkInvited: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
const readAloud = vi.hoisted(() => vi.fn());
vi.mock('../../components/ReadOut.tsx', async () => ({
  ...(await drawn()).READ_OUT,
  useReadOut: readAloud,
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/SummaryRows.tsx', () => ({
  NameText: ({ name, size }: { name: string; size: number }) => (
    <span data-address data-size={size}>
      {name}
    </span>
  ),
}));
vi.mock('../../components/Summary.tsx', () => ({ PageToast: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(1) };
});
vi.mock('../../offline.ts', () => ({
  usePullToRefresh: (_on: boolean, onRefresh: () => void) => ({ refreshing: false, onRefresh }),
}));
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => false,
  useOnScreenKeysUp: () => false,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', async () => ({
  ...(await drawn()).SHELL,
  useShell: () => ({ layout: 'phone', tell: () => undefined }),
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../overviewStages/useEventWays.ts', () => ({
  useEventWays: () => ({}),
  useOpensOver: () => () => undefined,
}));
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../guestList/GuestListFrame.tsx', () => ({
  sideOf: () => 0,
  Band: ({ asOf, onRetry }: { asOf: string; onRetry: () => void }) => (
    <button data-testid="band" onClick={onRetry}>
      {asOf}
    </button>
  ),
}));
vi.mock('../guestList/GuestListScreen.tsx', () => ({
  GuestListPage: (_: ComponentProps<typeof GuestListPage>) => null,
}));
vi.mock('../guestPage/GuestPage.tsx', () => ({ GuestPage: () => null }));
vi.mock('../guestPage/GuestPageMenu.tsx', () => ({ BarDots: () => null, GuestMenu: () => null }));
vi.mock('../guestPage/GuestPageParts.tsx', () => ({
  NoticeCard: ({ title, testID }: { title: string; testID: string }) => (
    <div data-testid={testID}>{title}</div>
  ),
}));
vi.mock('../guestPage/GuestPageRecord.tsx', () => ({
  AgreeSheet: () => null,
  RecordSheet: () => null,
}));
vi.mock('../guestPage/GuestPageSheets.tsx', () => ({
  ReplaceAsk: () => null,
  StandInSheet: () => null,
  TellSheet: () => null,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: shell.stacked, measure: null }),
}));
vi.mock('../addingGuests/AddingGuestsLayer.tsx', async (actual) => ({
  ...(await actual<typeof import('../addingGuests/AddingGuestsLayer.tsx')>()),
  LayerBody: ({ handle, children, testID }: ComponentProps<typeof LayerBody>) => {
    useImperativeHandle(handle, () => ({
      toRow: () => undefined,
      land: () => undefined,
      toStart: () => undefined,
      toEnd: () => undefined,
    }));

    return <div data-testid={testID}>{children as ReactNode}</div>;
  },
}));

const FORM = 'demo.editGuest';
const FIELDS = 'demo.addingGuests.form';
const ANSWER_MS = 1000;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.systemBack.length = 0;
  Object.assign(shell, { layout: 'phone', stacked: false, room: 0 });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, language: Language = 'en') =>
  act(() =>
    root.render(
      <GuestPageFrom key={`${state}.${language}`} start={STARTS[state].page} language={language} />,
    ),
  );
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

function get(testID: string): HTMLElement {
  const found = find(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => act(() => get(testID).click());
const answered = () => act(() => vi.advanceTimersByTime(ANSWER_MS));
const save = () => {
  press(`${FORM}.save`);
  answered();
};
const valueOf = (field: string) => (get(`${FIELDS}.${field}`) as HTMLInputElement).value;
const addressIn = (testID: string) => get(testID).querySelector('[data-address]')?.textContent;
const sizesIn = (within: Element | null) =>
  [...(within?.querySelectorAll<HTMLElement>('[data-size]') ?? [])].map(({ dataset }) =>
    Number(dataset.size),
  );
const savedSizes = (field: string) =>
  sizesIn(get(`${FORM}.${field}`).querySelector('[aria-label]')).slice(1);
const canSave = () => get(`${FORM}.save`).dataset.disabled === 'false';
const kept = () =>
  Object.values(visitNow().pages[LONG_LIST.id] ?? {}).find(({ fullName }) =>
    fullName.endsWith('Nwosu'),
  );

const lastRead = () =>
  readAloud.mock.calls.findLast(([words]) => /still needs? a choice/u.test(words))?.[0];

describe('each state a link opens', () => {
  it.each(STATE_KEYS)('%s', (state) => {
    draw(state);

    expect(find(`${FORM}.cards`)).not.toBeNull();
    expect(find(`${FORM}.changed`) != null).toBe(STARTS[state].page.edit?.before != null);
    expect(find(`${FORM}.ask`) != null).toBe(state === 'discard');
  });

  it.each(LANGUAGES)('in %s, with no key and no blank left in a sentence', (language) => {
    for (const state of STATE_KEYS) {
      draw(state, language);
      const said = [...host.querySelectorAll('[aria-label]')].map((one) =>
        one.getAttribute('aria-label'),
      );

      expect([host.textContent, ...said].join('\n'), state).not.toMatch(
        /\b(?:edit|form|guestList|guestNeeds)\.[a-zA-Z]|\{\{|undefined/u,
      );
    }
  });
});

describe('two hosts at once', () => {
  it('writes nothing until each conflict is chosen and Save is pressed again', () => {
    draw('try-conflict');
    save();

    expect(kept()).toMatchObject({ fullName: 'Dr Emeka Nwosu', email: 'dr.nwosu@example.com' });
    expect(valueOf('email')).toBe('emeka.n@example.com');
    expect(canSave()).toBe(false);
    expect(find(`${FORM}.fullName`)).toBeNull();

    press(`${FORM}.email.use`);
    expect(valueOf('email')).toBe('dr.nwosu@example.com');
    expect(canSave()).toBe(false);
    press(`${FORM}.mobile.keep`);
    expect(canSave()).toBe(true);
    expect(kept()).toMatchObject({ fullName: 'Dr Emeka Nwosu', mobile: '+442079460888' });

    save();
    expect(find(FORM)).toBeNull();
    expect(kept()).toMatchObject({
      fullName: 'Dr Chukwuemeka Nwosu',
      email: 'dr.nwosu@example.com',
      mobile: '+442079460321',
    });
    expect(
      guestsIn(visitNow(), LONG_LIST.id)?.some(({ name }) => name === 'Dr Chukwuemeka Nwosu'),
    ).toBe(true);
  });

  it('says each field’s two values, and which is empty', () => {
    draw('cleared');
    const said = get(`${FORM}.email`).querySelector('[aria-label]')?.getAttribute('aria-label');

    expect(said).toBe('Email address. Your version: emeka.n@example.com. Saved version: Empty.');
    press(`${FORM}.email.use`);
    expect(valueOf('email')).toBe('');
  });

  it('reads out how many are left to choose after a choice', () => {
    draw('contacts');
    const before = lastRead();
    expect(get(`${FORM}.changed`).textContent).toContain(before);

    press(`${FORM}.email.use`);
    expect(lastRead()).not.toBe(before);
    expect(get(`${FORM}.changed`).textContent).toContain(lastRead());
  });

  it('asks again only about what a newer save changed', () => {
    draw('again');
    expect(canSave()).toBe(true);
    save();

    expect(find(`${FORM}.email`)).not.toBeNull();
    expect(find(`${FORM}.mobile.chosen`)).not.toBeNull();
    expect(addressIn(`${FORM}.email`)).toBe('emeka@nwosu.example.com');
  });

  it.each([false, true])(
    'draws the saved address as the app draws one, never stepped down, and says and takes it as saved (large text: %s)',
    (stacked) => {
      shell.stacked = stacked;
      draw('contacts');
      const asked = get(`${FORM}.email`);

      expect(addressIn(`${FORM}.email`)).toBe('dr.nwosu@example.com');
      expect(asked.querySelector('[aria-label]')?.getAttribute('aria-label')).toContain(
        'Saved version: dr.nwosu@example.com.',
      );
      press(`${FORM}.email.use`);
      expect(valueOf('email')).toBe('dr.nwosu@example.com');
      expect(find(`${FORM}.mobile`)).not.toBeNull();
      expect(canSave()).toBe(false);
    },
  );

  it.each([
    ['contacts', 'email'],
    ['contacts', 'mobile'],
    ['cleared', 'email'],
    ['conflict', 'greetAs'],
    ['needs', 'allergies'],
  ] as const)('in %s, draws the saved %s at the size of a typed field', (state, field) => {
    draw(state);

    expect(savedSizes(field)).toEqual([CONTROL_TEXT_SIZE]);
  });

  it('draws a saved group and a saved companion at the size of the one above', () => {
    draw('conflict');
    expect(savedSizes('group')).toEqual([sizesIn(get(`${FIELDS}.group`))[0]]);

    draw('needs');
    const [above] = sizesIn(get(`${FIELDS}.companion.1`));
    expect(above).toBeGreaterThan(0);
    expect(new Set(savedSizes('companions'))).toEqual(new Set([above]));
  });

  it.each([false, true])(
    'keeps Save in sight, off, until all is chosen (large text: %s)',
    (stacked) => {
      shell.stacked = stacked;
      draw('contacts');
      expect(canSave()).toBe(false);

      press(`${FORM}.useTheirs`);
      expect(canSave()).toBe(true);
    },
  );

  it('answers every field from the top, and Change asks one again', () => {
    draw('contacts');
    press(`${FORM}.useTheirs`);
    expect(canSave()).toBe(true);
    press(`${FORM}.email.change`);

    expect(valueOf('email')).toBe('emeka.n@example.com');
    expect(canSave()).toBe(false);
  });
});

describe('a save that is refused', () => {
  it('offline, keeps what is typed and saves once the connection is back', () => {
    draw('try-offline');
    save();
    expect(get(`${FORM}.notSaved`).textContent).toContain('You are offline. Nothing was saved.');
    expect(valueOf('greet')).toBe('Emeka');

    press('band');
    expect(find('band')).toBeNull();
    expect(get(`${FORM}.notSaved`).textContent).toBe('Not saved. Nothing was changed. Try again.');
    expect(valueOf('greet')).toBe('Emeka');
    expect(kept()?.greetAs).not.toBe('Emeka');
    save();
    expect(kept()?.greetAs).toBe('Emeka');
  });

  it('keeps the choices when it fails', () => {
    draw('not-saved');
    expect(find(`${FORM}.email.chosen`)).not.toBeNull();
    save();
    expect(kept()).toMatchObject({ email: 'dr.nwosu@example.com', mobile: '+442079460321' });
  });

  it('never saves a guest who is gone', () => {
    draw('never-saved');
    save();
    save();

    expect(get(`${FORM}.notSaved`).textContent).toContain('Nothing was changed');
    expect(kept()?.greetAs).not.toBe('Emeka');
  });
});

it('closes with no question where nothing was typed', () => {
  draw('open');
  press(`${FORM}.cancel`);

  expect(find(FORM)).toBeNull();
});
