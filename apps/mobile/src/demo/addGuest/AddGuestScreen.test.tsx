// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LayerBody } from '../addingGuests/AddingGuestsLayer.tsx';
import { LANGUAGES, type Language, speechIn } from '../addingGuests/addingGuestsWords.ts';
import { NO_LIST, shell } from '../addingGuests/drawnForTests.tsx';
import type { Within } from '../guestList/GuestListScreen.tsx';
import { type Start, totalsOf } from '../guestList/guestListRules.ts';
import { listWords } from '../guestList/guestListWords.ts';
import { LONG_LIST, longListAt } from '../guestList/longList.ts';
import { GuestListRoute } from '../guestList/Route.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD, retried } from '../overviewStages/overviewStagesSample.ts';
import {
  arrive,
  begun,
  eventOf,
  guestsIn,
  keepVisit,
  kept,
  listedIn,
  startVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { AddGuestScreen } from './AddGuestScreen.tsx';
import { STATE_KEYS, type StateKey, startOf } from './guestFormStates.ts';
import { formSays } from './guestFormWords.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const page = vi.hoisted(() => ({ column: false, landed: [] as (string | boolean)[][] }));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', async () => ({
  backToField: (await drawn()).FIELD.focusChecked,
}));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => false,
  useOnScreenKeysUp: () => false,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/UnseenName.tsx', () => ({ UnseenName: () => null }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestPage/GuestPageScreen.tsx', () => ({
  Guests: ({
    ways,
    list,
    filter,
    notices,
  }: Pick<Within, 'ways' | 'notices'> & { list: Start; filter: string | null }) => (
    <div
      data-testid="list"
      data-list={`${list.stage} ${list.member} ${filter}`}
      data-large={list.largerText}
      data-offline={list.offlineAsOf}
    >
      {Object.entries(ways).map(([way, open]) => (
        <button key={way} data-testid={way} onClick={open} />
      ))}
      {notices?.(
        () => () => undefined,
        () => undefined,
        NO_LIST,
      )}
    </div>
  ),
  GuestsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../addingGuests/AddingGuestsPicks.tsx', () => ({
  ChoosePeople: () => null,
  NumberSheet: () => null,
  PickerStandIn: () => null,
}));
vi.mock('../addingGuests/AddingGuestsReview.tsx', () => ({ Review: () => null }));
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: page.column, measure: null }),
}));
vi.mock('../addingGuests/AddingGuestsLayer.tsx', async (actual) => ({
  ...(await actual<typeof import('../addingGuests/AddingGuestsLayer.tsx')>()),
  LayerBody: ({ handle, fades, children, testID }: ComponentProps<typeof LayerBody>) => {
    useImperativeHandle(handle, () => ({
      toRow: () => undefined,
      land: (tops, _whole, toFoot = false) => {
        page.landed.push([...(tops as unknown as (HTMLElement | null)[]).map(nameOf), toFoot]);
      },
      toStart: () => undefined,
      toEnd: () => page.landed.push(['end']),
    }));

    return (
      <div data-testid={testID} data-fades={fades === true}>
        {children}
      </div>
    );
  },
}));

const nameOf = (view: HTMLElement | null) => view?.dataset.testid ?? view?.textContent ?? '';

const { WORDS } = listWords('en');
const FORM = 'demo.addingGuests.form';
const SHEET = 'demo.addingGuests.companion';
const ASK = `${FORM}.ask`;
const NOTE = `${FORM}.note`;
const ONE_ANSWER_MS = 1700;
const OPENED_WAIT_MS = 12_100;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.systemBack.length = 0;
  Object.assign(shell, { layout: 'phone', stacked: false, room: 0 });
  Object.assign(page, { column: false, landed: [] });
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
    root.render(<AddGuestScreen key={`${state}.${language}`} state={state} language={language} />),
  );
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

function get(testID: string): HTMLElement {
  const found = find(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const valueOf = (testID: string) => (get(testID) as HTMLInputElement).value;
const press = (testID: string) => act(() => get(testID).click());
const systemBack = () => act(() => shell.systemBack.at(-1)?.());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const type = (testID: string, words: string) =>
  act(() => {
    const field = get(testID);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const guests = () => guestsIn(visitNow(), LONG_LIST.id) ?? [];
const totals = () => totalsOf(guests());
const called = (name: string) => guests().filter((one) => one.name === name);
const confirmed = () => find('demo.addingGuests.added.title')?.textContent;

const BEFORE = { guests: 999, people: 1183, notYetInvited: 59 };
const AFTER = { guests: 1000, people: 1186, notYetInvited: 60 };

describe('each state a link opens', () => {
  it.each(STATE_KEYS)('%s', (state) => {
    draw(state);
    const { added, left, save, open } = startOf(state);
    const held = save != null && save !== 'offline' && save !== 'refused';
    const onList = added != null || left != null;

    expect(find(FORM) == null).toBe(onList);
    expect(find(`${FORM}.cards`) != null).toBe(!onList && !held);
    expect(find('demo.addingGuests.unsure') != null).toBe(left != null);
    expect(find(SHEET) != null).toBe(open != null && typeof open === 'object');
    expect(find(ASK) != null).toBe(['duplicate', 'discard', 'leaving'].includes(String(open)));
    expect(totals().guests).toBe(added == null ? 999 : 1000);
  });
});

describe('in each language', () => {
  it.each(LANGUAGES)(
    'draws every state in %s, with no key and no blank left in a sentence',
    (language) => {
      for (const state of STATE_KEYS) {
        draw(state, language);
        const said = [...host.querySelectorAll('[aria-label]')].map((one) =>
          one.getAttribute('aria-label'),
        );
        expect([host.textContent, ...said].join('\n'), state).not.toMatch(
          /\{\{|\b(?:account|form|guest[A-Z]\w+|story|toast)\.[a-z]/u,
        );
      }
    },
  );

  it('waits, asks and thanks in the language shown', () => {
    draw('filled', 'fr');
    press(`${FORM}.add`);
    expect(get(`${FORM}.add`).textContent).toBe('Ajout en cours…');
    wait(ONE_ANSWER_MS);
    expect(confirmed()).toBe('Vous avez ajouté Kelechi Nwosu et 2 accompagnants.');
    draw('duplicate', 'es');
    expect(get(ASK).textContent).toContain('Dr Emeka Nwosu ya está en la lista');
    draw('discard', 'pt');
    expect(get(`${ASK}.keep`).textContent).toBe('Continuar a editar');
  });
});

describe('Add', () => {
  it('adds the guest once, with everything counted, and says so', () => {
    draw('filled');
    expect(totals()).toEqual(BEFORE);
    press(`${FORM}.add`);
    press(`${FORM}.add`);

    expect(get(`${FORM}.add`).textContent).toBe('Adding…');
    expect(get(`${FORM}.cards`).dataset.pointers).toBe('none');
    expect(get(`${FORM}.cancel`).dataset.disabled).toBe('true');
    systemBack();
    expect(find(ASK)).toBeNull();
    wait(ONE_ANSWER_MS);

    expect(find(FORM)).toBeNull();
    expect(totals()).toEqual(AFTER);
    expect(called('Kelechi Nwosu')).toHaveLength(1);
    expect(confirmed()).toBe('Added Kelechi Nwosu and 2 companions.');
    press(WORDS.add);
    expect(valueOf(`${FORM}.name`)).toBe('');
  });

  it('takes another guest in the same visit, each once', () => {
    draw('blank');
    for (const name of ['Ruth Example', 'Sam Example']) {
      if (find(FORM) == null) press(WORDS.add);
      type(`${FORM}.name`, name);
      press(`${FORM}.add`);
      wait(ONE_ANSWER_MS);
    }

    expect([called('Ruth Example').length, called('Sam Example').length]).toEqual([1, 1]);
    expect(totals()).toEqual({ guests: 1001, people: 1185, notYetInvited: 61 });
  });

  it('with no name marks it, puts the cursor in it, and keeps the mark until it is written', () => {
    draw('blank');
    press(`${FORM}.add`);

    expect(get(`${FORM}.wrong`).textContent).toContain('1 required field is missing');
    expect(get(`${FORM}.name`).dataset.wrong).toBe('true');
    expect(document.activeElement).toBe(get(`${FORM}.name`));
    type(`${FORM}.name`, '  ');
    expect(find(`${FORM}.wrong`)).not.toBeNull();
    type(`${FORM}.name`, 'Ruth Example');
    expect(find(`${FORM}.wrong`)).toBeNull();
    press(`${FORM}.add`);
    wait(ONE_ANSWER_MS);

    expect(called('Ruth Example')).toMatchObject([{ companions: [], invited: false }]);
    expect(confirmed()).toBe('Ruth Example added.');
  });

  it('asks about a name already on the list, and adds a second only when told to', () => {
    draw('blank');
    type(`${FORM}.name`, 'Dr Emeka Nwosu');
    press(`${FORM}.add`);
    press(`${ASK}.change`);
    expect(document.activeElement).toBe(get(`${FORM}.name`));
    press(`${FORM}.add`);
    systemBack();
    expect(find(ASK)).toBeNull();
    press(`${FORM}.add`);
    press(`${ASK}.anyway`);
    wait(ONE_ANSWER_MS);

    expect(called('Dr Emeka Nwosu')).toHaveLength(2);
  });
});

describe('a save with no answer', () => {
  it('holds what was sent until it is known, and adds the guest once however often it is sent', () => {
    draw('unconfirmed');
    expect(get(FORM).textContent).toContain('A seat away from the band');
    expect(get(`${FORM}.add`).dataset.disabled).toBe('true');
    press(`${FORM}.retry`);
    expect(find(`${FORM}.waiting`)).not.toBeNull();
    for (let turn = 0; turn < 6 && find(FORM) != null; turn += 1) {
      wait(ONE_ANSWER_MS);
      if (find(`${FORM}.checkAgain`) != null) press(`${FORM}.checkAgain`);
    }

    expect(totals()).toEqual(AFTER);
    expect(called('Kelechi Nwosu')).toHaveLength(1);
  });

  it('offers no second save where one is not safe', () => {
    draw('noResend');

    expect(find(`${FORM}.checkAgain`)).not.toBeNull();
    expect(find(`${FORM}.retry`)).toBeNull();
  });

  it('stays long enough to be read where the link opens on it', () => {
    draw('checking');
    wait(ONE_ANSWER_MS);
    expect(find(`${FORM}.waiting`)).not.toBeNull();
    wait(OPENED_WAIT_MS);

    expect(find(`${FORM}.waiting`)).toBeNull();
  });

  it('is left only after asking', () => {
    draw('unconfirmed');
    press(`${FORM}.cancel`);
    press(`${ASK}.stay`);
    expect(find(FORM)).not.toBeNull();
    press(`${FORM}.cancel`);
    press(`${ASK}.leave`);

    expect(find(FORM)).toBeNull();
    expect(totals()).toEqual(BEFORE);
  });
});

describe('a save that failed', () => {
  it.each(['offline', 'refused'] as const)(
    '%s keeps every detail, and Add tries again',
    (state) => {
      draw(state);
      expect(find(`${FORM}.notSaved`)).not.toBeNull();
      expect(valueOf(`${FORM}.greet`)).toBe('Auntie Kelechi');
      press(`${FORM}.add`);
      expect(find(`${FORM}.notSaved`)).toBeNull();
      for (let turn = 0; turn < 4 && find(FORM) != null; turn += 1) {
        wait(ONE_ANSWER_MS);
        if (find(`${FORM}.notSaved`) != null) press(`${FORM}.add`);
      }

      expect(totals()).toEqual(AFTER);
    },
  );
});

describe('Cancel', () => {
  it('closes an untouched form at once, and asks before it loses anything', () => {
    draw('blank');
    press(`${FORM}.cancel`);
    expect(find(FORM)).toBeNull();
    press(WORDS.add);
    type(`${FORM}.name`, 'Ruth');
    press(`${FORM}.cancel`);
    press(`${ASK}.keep`);
    expect(valueOf(`${FORM}.name`)).toBe('Ruth');
    systemBack();
    press(`${ASK}.discard`);

    expect(find(FORM)).toBeNull();
  });
});

describe('companions', () => {
  const row = (nth: number) => `${FORM}.companion.${nth}`;
  const labelOf = (testID: string) => get(testID).getAttribute('aria-label');

  it('are written in their own sheet, and kept only by Done', () => {
    draw('blank');
    type(`${FORM}.name`, 'Ruth Example');
    press(`${FORM}.companions.add`);
    wait(1);
    expect(document.activeElement).toBe(get(`${SHEET}.name`));
    press(`${SHEET}.cancel`);
    expect(find(row(1))).toBeNull();
    press(`${FORM}.companions.add`);
    expect(get(`${SHEET}.name`).getAttribute('placeholder')).toBe('Guest of Ruth Example');
    press(`${SHEET}.done`);
    expect(labelOf(row(1))).toBe('Guest of Ruth Example');
    press(row(1));
    type(`${SHEET}.name`, 'Sam Example');
    press(`${SHEET}.allergy.peanuts`);
    press(`${SHEET}.done`);

    expect(labelOf(row(1))).toBe('Sam Example, Peanuts');
    expect(labelOf(`${row(1)}.remove`)).toBe('Remove Sam Example');
  });

  it('ask before a change to one is lost, and the form behind is untouched', () => {
    draw('companion');
    type(`${SHEET}.name`, 'Obi');
    systemBack();
    press(`${ASK}.keep`);
    expect(valueOf(`${SHEET}.name`)).toBe('Obi');
    press(`${SHEET}.cancel`);
    press(`${ASK}.discard`);

    expect(find(SHEET)).toBeNull();
    expect(labelOf(row(1))).toContain('Obinna Eze');
    expect(valueOf(`${FORM}.name`)).toBe('Kelechi Nwosu');
  });

  it('hold Done back on an Other with no words, in the sheet and not in the form', () => {
    draw('companion');
    press(`${SHEET}.diet.other`);
    expect(document.activeElement).toBe(get(`${SHEET}.diet.which`));
    press(`${SHEET}.done`);

    expect(find(`${SHEET}.wrong`)).not.toBeNull();
    expect(find(`${FORM}.wrong`)).toBeNull();
    press(`${SHEET}.diet.other`);
    expect(find(`${SHEET}.wrong`)).toBeNull();
    press(`${SHEET}.done`);
    expect(find(SHEET)).toBeNull();
  });

  it('come back to their place with Undo', () => {
    draw('filled');
    press(`${row(1)}.remove`);
    expect(get(`${FORM}.companions.removed`).textContent).toContain('Obinna Eze removed.');
    expect(find(row(2))).toBeNull();
    press(`${FORM}.companions.undo`);

    expect(find(`${FORM}.companions.removed`)).toBeNull();
    expect(labelOf(row(1))).toContain('Obinna Eze');
    expect(labelOf(row(2))).toBe('Guest of Kelechi Nwosu');
  });

  it('stop at ten', () => {
    draw('ten');
    expect(find(`${FORM}.companions.add`)).toBeNull();
    press(`${row(10)}.remove`);
    press(`${FORM}.companions.add`);
    press(`${SHEET}.cancel`);
    expect(find(`${FORM}.companions.undo`)).not.toBeNull();
    press(`${FORM}.companions.add`);
    press(`${SHEET}.done`);

    expect(find(row(10))).not.toBeNull();
    expect(find(`${FORM}.companions.undo`)).toBeNull();
  });
});

describe('on an iPad', () => {
  const turn = (layout: 'landscape' | 'portrait') => {
    shell.layout = layout;
    draw('filled');
  };

  it('keeps what is typed and the companion that is open as it is turned', () => {
    turn('landscape');
    type(`${FORM}.greet`, 'Auntie K');
    press(`${FORM}.companion.1`);
    type(`${SHEET}.name`, 'Obinna Example');
    const sheet = get(SHEET);
    turn('portrait');

    expect(get(SHEET)).toBe(sheet);
    expect(valueOf(`${SHEET}.name`)).toBe('Obinna Example');
    turn('landscape');
    press(`${SHEET}.done`);
    expect(valueOf(`${FORM}.greet`)).toBe('Auntie K');
    expect(host.textContent).toContain('Obinna Example');
  });

  it('asks over the sheet it asks about, and what is under the question is not read', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      turn(layout);
      press(`${FORM}.cancel`);
      expect(get(FORM).contains(get(ASK))).toBe(true);
      expect(get(`${FORM}.body`).closest('[data-unheard="true"]')).not.toBeNull();
      expect(get(ASK).closest('[data-unheard="true"]')).toBeNull();
      press(`${ASK}.keep`);

      press(`${FORM}.companion.1`);
      type(`${SHEET}.name`, layout);
      press(`${SHEET}.cancel`);
      expect(get(SHEET).contains(get(ASK))).toBe(true);
      expect(get(ASK).closest('[data-unheard="true"]')).toBeNull();
      press(`${ASK}.discard`);
      expect(find(SHEET)).toBeNull();
    }
  });

  it('says both sentences under Full name upright, and one with a tip on its side', () => {
    const line = 'A full name is enough. Adding a guest sends no message or invitation.';
    turn('portrait');
    expect(host.textContent).toContain(line);
    expect(find(`${FORM}.tip`)).toBeNull();
    turn('landscape');
    expect(host.textContent).not.toContain(line);
    expect(find(`${FORM}.tip`)).not.toBeNull();
  });

  it.each([
    ['en', 520, true],
    ['es', 520, false],
    ['fr', 520, true],
    ['pt', 520, false],
    ['en', 392, false],
    ['fr', 392, true],
  ] as const)('in %s, %i wide, keeps the tip unless both sentences fit', (language, room, fits) => {
    Object.assign(shell, { layout: room === 520 ? 'portrait' : 'landscape', room });
    draw('filled', language);
    const { t } = speechIn(language);
    const both = `${formSays(t, 'nameEnough')} ${formSays(t, 'sendsNothing')}`;

    expect(get(FORM).textContent?.includes(both)).toBe(fits);
    expect(find(`${FORM}.tip`) == null).toBe(fits);
    if (!fits) {
      press(`${FORM}.tip`);
      expect(get(`${FORM}.tip.words`).textContent).toBe(formSays(t, 'sendsNothing'));
    }
  });
});

describe('the fields', () => {
  it('counts a ticked Other only once it says something', () => {
    draw('blank');
    const noted = () => /(\d+) noted|None noted/u.exec(get(FORM).textContent ?? '')?.[0];
    press(`${FORM}.allergy.peanuts`);
    press(`${FORM}.allergy.other`);
    expect([noted(), document.activeElement]).toEqual(['1 noted', get(`${FORM}.allergy.which`)]);
    type(`${FORM}.allergy.which`, 'Kiwi');

    expect(noted()).toBe('2 noted');
  });

  it.each(LANGUAGES)(
    'in %s, keeps Greet as’s guidance in a named tip under its field',
    (language) => {
      Object.assign(shell, { layout: 'phone', room: 340 });
      draw('tip', language);
      const { t } = speechIn(language);
      const tip = get(`${FORM}.greetTip`);

      expect(get(FORM).textContent).not.toContain(t('guestList.greetAsHint'));
      expect(tip.getAttribute('aria-label')).toBe(
        formSays(t, 'helpWith', { field: t('guestList.greetAs') }),
      );
      press(`${FORM}.greetTip`);
      expect(get(`${FORM}.greetTip.words`).textContent).toBe(t('guestList.greetAsHint'));
      expect(find(`${FORM}.tip.words`)).toBeNull();
      type(`${FORM}.greet`, 'Auntie Bisi');
      expect(find(`${FORM}.greetTip.words`)).not.toBeNull();
      press(`${FORM}.greetTip`);
      expect(find(`${FORM}.greetTip.words`)).toBeNull();
    },
  );

  it('shows guidance that fits on one line as that line, with no mark', () => {
    const { t } = speechIn('en');
    Object.assign(shell, { layout: 'phone', room: 10_000 });
    draw('tip', 'en');

    for (const [tip, words] of [
      [`${FORM}.greetTip`, t('guestList.greetAsHint')],
      [`${FORM}.contactsTip`, t('fromContacts.line')],
      [`${NOTE}Tip`, t('guestNeeds.noteHint')],
    ] as const) {
      expect(get(FORM).textContent).toContain(words);
      expect(find(tip)).toBeNull();
    }
  });

  it('closes the tip as Greet as takes the cursor', () => {
    draw('tip');
    expect(get(`${FORM}.tip`).dataset.expanded).toBe('true');
    act(() => get(`${FORM}.greet`).focus());
    expect(find(`${FORM}.tip.words`)).toBeNull();
    press(`${FORM}.tip`);

    expect(find(`${FORM}.tip.words`)).not.toBeNull();
  });

  it('checks an address each time it is left, and not while it is typed', () => {
    draw('blank');
    act(() => get(`${FORM}.email`).focus());
    type(`${FORM}.email`, 'ruth@example');
    expect(get(`${FORM}.email`).dataset.wrong).toBe('false');
    act(() => get(`${FORM}.email`).blur());
    expect(get(`${FORM}.email`).dataset.wrong).toBe('true');
    act(() => get(`${FORM}.email`).focus());
    type(`${FORM}.email`, 'ruth@example.com');
    expect(get(`${FORM}.email`).dataset.wrong).toBe('true');
    act(() => get(`${FORM}.email`).blur());

    expect(get(`${FORM}.email`).dataset.wrong).toBe('false');
  });

  it('chooses a group from the event’s, or makes one with the guest', () => {
    draw('blank');
    press(`${FORM}.group`);
    press('demo.addingGuests.group.1');
    const first = get(`${FORM}.group`).textContent;
    expect(find('demo.addingGuests.group')).toBeNull();
    expect(guests().some((one) => one.group === first)).toBe(true);
    press(`${FORM}.group`);
    type('demo.addingGuests.group.typed', 'Choir');
    press('demo.addingGuests.group.create');

    expect(get(`${FORM}.group`).textContent).toBe('Choir');
    expect(get(FORM).textContent).toContain('Choir');
    press(`${FORM}.group`);
    press('demo.addingGuests.group.none');
    expect(get(`${FORM}.group`).textContent).toBe('No group');
  });

  it('chooses the language, each in its own name', () => {
    draw('blank');
    press(`${FORM}.language`);
    press('demo.addingGuests.language.fr');

    expect(get(`${FORM}.language`).textContent).toBe('Français');
  });
});

describe('a refused press', () => {
  it.each(['phone', 'portrait'] as const)(
    'goes to the card of the first field it marks in one column (%s)',
    (layout) => {
      shell.layout = layout;
      draw('wrong');
      press(`${FORM}.add`);

      expect(page.landed).toHaveLength(2);
      expect(page.landed[1]).toEqual([expect.stringMatching(/^ContactEmail address/u), true]);
    },
  );

  it('moves neither column on an iPad on its side', () => {
    shell.layout = 'landscape';
    draw('wrong');
    press(`${FORM}.add`);

    expect(page.landed).toEqual([]);
  });

  it('goes to the field itself at the accessibility sizes, where its reason leaves no room for more', () => {
    shell.stacked = true;
    draw('otherRefused');

    expect(page.landed).toEqual([
      [
        expect.stringMatching(/^Needs/u),
        expect.stringMatching(/^What else do they need\?Required Say which/u),
        `${FORM}.access.which`,
        false,
      ],
    ]);
  });
});

const EVENT = eventNamed(longListAt('planning', 'manager').told.event, 'en');

describe('the event a guest is added to (AD-02)', () => {
  it.each(['phone', 'portrait', 'landscape'] as const)(
    'is said over the title and read after it, and leaves Cancel and Add their presses: %s',
    (layout) => {
      shell.layout = layout;
      draw('filled');
      const bar = get(`${FORM}.event`).closest<HTMLElement>('[data-order]');
      expect(bar?.textContent).toBe(`${EVENT}CancelAdd guestAdd`);
      const read = bar?.dataset.order?.split(' ').map((id) => document.getElementById(id));
      expect(read?.map((part) => part?.textContent)).toEqual(['Cancel', 'Add guest', EVENT, 'Add']);
      expect(get(`${FORM}.event`).closest('[data-pointers="none"]')).not.toBeNull();
      press(`${FORM}.add`);

      expect(get(`${FORM}.add`).textContent).toBe('Adding…');
    },
  );

  it('is not said again over a companion', () => {
    draw('filled');
    press(`${FORM}.companion.1`);

    expect(get(SHEET).textContent).not.toContain(EVENT);
  });

  it('stays over the title where both go with the page, and a failed save opens on the title', () => {
    Object.assign(page, { column: true });
    draw('offline');
    expect(get(`${FORM}.cancel`).closest('[data-order]')).toBeNull();
    press(`${FORM}.add`);
    page.landed.length = 0;
    wait(ONE_ANSWER_MS);

    expect(find(`${FORM}.notSaved`)).not.toBeNull();
    expect(page.landed).toEqual([['Add guest', false]]);
  });
});

describe('at the accessibility sizes', () => {
  const isBefore = (one: string, other: string) =>
    (get(one).compareDocumentPosition(get(other)) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  it('leaves Cancel alone over the form in one column, with the title first and Add last', () => {
    Object.assign(page, { column: true });
    draw('filled');
    const body = get(`${FORM}.body`);

    expect(body.contains(get(`${FORM}.cancel`))).toBe(false);
    expect(body.textContent?.startsWith(`${EVENT}Add guestWho`)).toBe(true);
    expect(get(FORM).querySelector('[data-order]')?.textContent).toBe(`${EVENT}Add guest`);
    expect(body.contains(get(`${FORM}.add`))).toBe(true);
    expect(isBefore(NOTE, `${FORM}.add`)).toBe(true);
    press(`${FORM}.companion.1`);
    expect(get(`${SHEET}.body`).textContent).toMatch(/^CompanionWho/u);
    expect(isBefore(`${SHEET}.note`, `${SHEET}.done`)).toBe(true);
    press(`${SHEET}.done`);

    expect(find(SHEET)).toBeNull();
  });

  it('fades the form at its foot in one column, and not in a companion’s sheet', () => {
    const fades = (testID: string) => get(`${testID}.body`).dataset.fades;
    page.column = true;
    draw('blank');
    expect(fades(FORM)).toBe('true');

    draw('companion');
    expect([fades(FORM), fades(SHEET)]).toEqual(['true', 'false']);

    page.column = false;
    draw('blank');
    expect(fades(FORM)).toBe('false');
  });

  it('keeps the words of a save on its way in view at the column’s end', () => {
    Object.assign(page, { column: true });
    draw('filled');
    press(`${FORM}.add`);

    expect(get(`${FORM}.add`).textContent).toBe('Adding…');
    expect(page.landed).toEqual([['end']]);
  });

  it('has no Add in the column while a save has no answer', () => {
    Object.assign(page, { column: true });
    draw('unconfirmed');

    expect(find(`${FORM}.add`)).toBeNull();
    expect(find(`${FORM}.retry`)).not.toBeNull();
  });

  it('keeps Add in the bar where the form has its room', () => {
    draw('filled');

    expect(get(`${FORM}.body`).contains(get(`${FORM}.add`))).toBe(false);
  });

  it('has each name whole, on as many lines as it takes, and no other field (AD-06)', () => {
    const grow = () =>
      ['name', 'greet', 'email', 'number'].map((field) => get(`${FORM}.${field}`).dataset.grows);
    draw('filled');
    expect(grow()).toEqual(['false', 'false', 'false', 'false']);
    shell.stacked = true;
    draw('nameEdited');
    expect(grow()).toEqual(['true', 'true', 'false', 'false']);
    draw('companion');

    expect(get(`${SHEET}.name`).dataset.grows).toBe('true');
  });

  it('keeps the field being typed in as it was when the text size changes, until it is left (AD-12)', () => {
    const name = () => get(`${FORM}.name`);
    const larger = (stacked: boolean) => {
      shell.stacked = stacked;
      draw('filled');
    };
    larger(true);
    act(() => name().focus());
    larger(false);
    expect(name().dataset.grows).toBe('true');
    expect(get(`${FORM}.greet`).dataset.grows).toBe('false');
    act(() => name().blur());
    expect(name().dataset.grows).toBe('false');

    act(() => name().focus());
    larger(true);
    expect(name().dataset.grows).toBe('false');
    act(() => name().blur());
    expect(name().dataset.grows).toBe('true');
  });

  it('says beside the box what one line of a placeholder would cut', () => {
    shell.stacked = true;
    draw('companionBlank');
    const listed = 'Guest of Kelechi Nwosu';
    expect(get(`${SHEET}.name`).getAttribute('placeholder')).toBe('');
    expect(get(SHEET).textContent).toContain(listed);
    type(`${SHEET}.name`, 'Obi');
    expect(get(SHEET).textContent).not.toContain(listed);

    draw('blank');
    press(`${FORM}.group`);
    expect(get('demo.addingGuests.group.typed').getAttribute('placeholder')).toBe('');
    type('demo.addingGuests.group.typed', 'x'.repeat(200));
    expect(page.landed.at(-1)?.at(0)).toMatch(/^ A group name/u);
  });
});

describe('the list an event’s own page opens (AD-01)', () => {
  const WEDDING = eventOf('day');
  const openList = (event: string | null, filter: 'coming' | null = null) =>
    act(() =>
      root.render(
        <GuestListRoute key={event} state="top" event={event} filter={filter} language="en" />,
      ),
    );
  const named = (event: string, name: string) =>
    (guestsIn(visitNow(), event) ?? []).filter((one) => one.name === name).length;
  const listOf = () => get('list').dataset.list;
  const add = (name: string) => {
    press(WORDS.add);
    type(`${FORM}.name`, name);
    press(`${FORM}.add`);
    wait(ONE_ANSWER_MS);
  };

  beforeEach(() => keepVisit(begun('day')));

  it('adds to that event and to no other', () => {
    const other = listedIn(visitNow()).find((one) => one.told.event.id !== WEDDING);
    if (other == null) throw new Error('The visit has one event.');
    const { id } = other.told.event;
    const before = guestsIn(visitNow(), WEDDING)?.length ?? 0;
    const invited = visitNow().events[WEDDING]?.told.guests.invited;
    openList(WEDDING, 'coming');
    expect(listOf()).toBe('day manager coming');

    add('Ama Rivers');
    expect(named(WEDDING, 'Ama Rivers')).toBe(1);
    expect(guestsIn(visitNow(), WEDDING)).toHaveLength(before + 1);
    expect(visitNow().events[WEDDING]?.told.guests.invited).toBe(invited);
    expect(confirmed()).toBe('Ama Rivers added.');
    expect(listOf()).toBe('day manager null');

    openList(id);
    add('Irene Grant');
    expect(named(id, 'Irene Grant')).toBe(1);
    expect(named(id, 'Ama Rivers')).toBe(0);
    expect(named(WEDDING, 'Irene Grant')).toBe(0);
  });

  it('adds nobody once the form is cancelled', () => {
    const before = guestsIn(visitNow(), WEDDING);
    openList(WEDDING);
    press(WORDS.add);
    press(`${FORM}.cancel`);
    expect(find(`${FORM}.name`)).toBeNull();
    expect(guestsIn(visitNow(), WEDDING)).toBe(before);
  });

  const online = (event: string) => {
    const told = visitNow().events[event]?.told;
    if (told == null) throw new Error('The visit has not this event.');
    act(() => keepVisit(kept(visitNow(), event, { told: retried(told) })));
  };

  it.each([
    ['an event’s own list', 'top', WEDDING],
    ['the long list’s offline link', 'offline', null],
  ] as const)(
    'adds nobody while %s is offline, keeps what was typed, and adds once Try again has read',
    (_name, state, event) => {
      const id = event ?? LONG_LIST.id;
      keepVisit(begun('dayOffline'));
      act(() =>
        root.render(<GuestListRoute state={state} event={event} filter={null} language="en" />),
      );
      const before = guestsIn(visitNow(), id);
      add('Ama Rivers');
      expect(find(`${FORM}.notSaved`)).not.toBeNull();
      expect(valueOf(`${FORM}.name`)).toBe('Ama Rivers');
      expect(guestsIn(visitNow(), id)).toBe(before);
      expect(confirmed()).toBeUndefined();

      online(id);
      press(`${FORM}.add`);
      wait(ONE_ANSWER_MS);
      expect(named(id, 'Ama Rivers')).toBe(1);
      expect(confirmed()).toBe('Ama Rivers added.');
    },
  );

  it.each([
    ['an event’s own list', 'top', WEDDING],
    ['the long list', 'large', null],
  ] as const)(
    'has %s back in front of another demo’s visit, and adds to it',
    (_name, state, event) => {
      const id = event ?? LONG_LIST.id;
      act(() =>
        root.render(<GuestListRoute state={state} event={event} filter={null} language="en" />),
      );
      const before = guestsIn(visitNow(), id)?.length ?? 0;
      const opensOn = listOf();
      act(() => {
        if (event == null) keepVisit(begun('day'));
        else startVisit(longListAt('planning', 'manager'), []);
      });
      expect(guestsIn(visitNow(), id)).toBeNull();

      act(() => shell.toFront());
      expect(guestsIn(visitNow(), id)).toHaveLength(before);
      expect(listOf()).toBe(opensOn);
      add('Ama Rivers');
      expect(named(id, 'Ama Rivers')).toBe(1);
      expect(guestsIn(visitNow(), id)).toHaveLength(before + 1);
    },
  );

  it.each([
    ['day', 'dayOffline'],
    ['dayOffline', 'day'],
  ] as const)('opens again as the event now is, begun as %s and then as %s', (was, is) => {
    const offline = (state: 'day' | 'dayOffline') => TOLD[state].offlineAsOf ?? undefined;
    keepVisit(begun(was));
    openList(WEDDING);
    const opened = get('list');
    act(() => shell.toFront());
    expect(get('list')).toBe(opened);
    expect(opened.dataset.offline).toBe(offline(was));

    act(() => void arrive(is, null));
    act(() => shell.toFront());
    expect(get('list').dataset.offline).toBe(offline(is));
    add('Ama Rivers');
    expect(find(`${FORM}.notSaved`) != null).toBe(is === 'dayOffline');
    expect(named(WEDDING, 'Ama Rivers')).toBe(is === 'dayOffline' ? 0 : 1);
  });

  it('opens again for a reader who may only view, once a link begins the event as one', () => {
    openList(WEDDING);
    act(() => void arrive('canView', null));
    act(() => shell.toFront());

    expect(listOf()).toContain(' viewer ');
  });

  it.each(['large', 'largeLater'] as const)(
    'keeps the larger text of %s once added to',
    (state) => {
      act(() =>
        root.render(<GuestListRoute state={state} event={null} filter={null} language="en" />),
      );
      add('Ama Rivers');
      expect(confirmed()).toBe('Ama Rivers added.');
      expect(get('list').dataset.large).toBe('true');
    },
  );

  it.each([null, WEDDING])('has every way to add, with the event %s', (event) => {
    openList(event);
    for (const way of [WORDS.add, WORDS.fromContacts, WORDS.paste])
      expect(find(way)).not.toBeNull();
  });
});
