// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { AddingGuestsScreen } from '../addingGuests/AddingGuestsScreen.tsx';
import { laterOn } from '../addingGuests/addingGuestsKept.ts';
import type { StateKey as ListState } from '../addingGuests/addingGuestsStates.ts';
import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { PageBehind, shell } from '../addingGuests/drawnForTests.tsx';
import type { FrameProps } from '../guestList/GuestListFrame.tsx';
import type { ListProps } from '../guestList/GuestListPhone.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { listWords } from '../guestList/guestListWords.ts';
import { LONG_LIST } from '../guestList/longList.ts';
import { GuestListRoute } from '../guestList/Route.tsx';
import type { Landing } from '../guestList/useLanding.ts';
import {
  begun,
  eventOf,
  guestsIn,
  keepVisit,
  listedIn,
  relisted,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { AddGuestScreen } from './AddGuestScreen.tsx';
import type { StateKey } from './guestFormStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const page = vi.hoisted(() => {
  const now = {
    list: null as ListProps | null,
    landings: [] as Landing[],
    revealed: [] as Landing[],
    said: [] as string[],
    /** What the screen reader is on. */
    holds: null as HTMLElement | null,
    toEvents: 0,
    drawsFor: 0,
  };

  return Object.assign(now, {
    draws: (props: ListProps) => {
      now.list = props;
      if (now.drawsFor > 0) vi.setSystemTime(Date.now() + now.drawsFor);
      now.drawsFor = 0;
    },
  });
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => ({
  ...(await drawn()).ROUTER,
  router: {},
  useNavigation: () => ({}),
}));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../offline.ts', () => ({
  usePullToRefresh: (_on: boolean, onRefresh: () => void) => ({ refreshing: false, onRefresh }),
}));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/GuestInvitation.tsx', () => ({ MarkInvited: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect, useRef } = await import('react');

  return {
    ...(await drawn()).READ_OUT,
    moveThenSay: (words: string, move: () => void) => {
      const wait = setTimeout(() => {
        page.said.push(words);
        move();
      });

      return () => clearTimeout(wait);
    },
    readOut: (words: string) => {
      page.said.push(words);

      return () => undefined;
    },
    useReadOut: (
      words: string | null,
      { quietAtMount = false, answer }: { quietAtMount?: boolean; answer?: unknown } = {},
    ) => {
      const quiet = useRef(quietAtMount);
      useEffect(() => {
        if (words != null && !quiet.current) page.said.push(words);
        quiet.current = false;
      }, [words, answer]);
    },
  };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Summary.tsx', () => ({ PageToast: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(1) };
});
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => false,
  useOnScreenKeysUp: () => false,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  screenReaderHolds: async (view: HTMLElement | null) => view != null && view === page.holds,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({ MakeLiveQuestion: () => null }));
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { createContext } = await import('react');

  return { ...(await drawn()).MARKS, Grown: createContext(1) };
});
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../addingGuests/AddingGuestsPicks.tsx', () => ({
  ChoosePeople: () => null,
  NumberSheet: () => null,
  PickerStandIn: () => null,
}));
vi.mock('../addingGuests/AddingGuestsReview.tsx', () => ({ Review: () => null }));
vi.mock('../guestList/GuestListFrame.tsx', async () => {
  const { Drawn } = await drawn();
  const { useSystemBack } = await import('../../components/useSystemBack.ts');

  return {
    phoneFoot: () => 0,
    sideOf: () => 0,
    GuestListFrame: ({
      covered,
      backToList,
      closes,
      children,
    }: Pick<FrameProps, 'covered' | 'backToList' | 'closes' | 'children'>) => {
      const close = backToList ?? closes;
      useSystemBack(!covered, () => {
        if (close == null) page.toEvents += 1;
        else close();
      });

      return <Drawn>{children}</Drawn>;
    },
  };
});
vi.mock('../guestList/GuestListGuest.tsx', () => ({ GuestStandIn: () => null }));
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../guestList/GuestListRead.tsx', () => ({ NotRead: () => null }));
vi.mock('../guestList/GuestListPhone.tsx', () => ({ PhoneList: List }));
vi.mock('../guestList/GuestListTable.tsx', () => ({ GuestTable: List }));
vi.mock('../editGuest/EditGuest.tsx', () => ({ EditGuest: () => null }));
vi.mock('../guestPage/GuestPage.tsx', () => ({ GuestPage: () => null }));
vi.mock('../guestPage/GuestPageMenu.tsx', () => ({ BarDots: () => null, GuestMenu: () => null }));
vi.mock('../guestPage/GuestPageRecord.tsx', () => ({
  AgreeSheet: () => null,
  RecordSheet: () => null,
}));
vi.mock('../guestPage/GuestPageSheets.tsx', () => ({
  ReplaceAsk: () => null,
  StandInSheet: () => null,
  TellSheet: () => null,
}));

/** The list with its notices, on any device: what it is given stands in `page.list`. */
function List({ props }: { props: ListProps }) {
  page.draws(props);

  return (
    <div data-testid="list">
      {props.notices?.(
        (landing, then) => {
          page.landings.push(landing);
          then();

          return () => undefined;
        },
        (landing) => {
          page.revealed.push(landing);

          return () => undefined;
        },
      )}
    </div>
  );
}

const { WORDS } = listWords('en');
const FORM = 'demo.addingGuests.form';
const ASK = `${FORM}.ask`;
const ADDED = 'demo.addingGuests.added';
const SHOW = `${ADDED}.show`;
const UNSURE = 'demo.addingGuests.unsure';
const ACT = `${UNSURE}.action`;
const WEDDING = eventOf('day');
const ANSWER_MS = 1700;
const OPENED_WAIT_MS = 12_100;
const BEFORE = { guests: 999, people: 1183, notYetInvited: 59 };
const AFTER = { guests: 1000, people: 1186, notYetInvited: 60 };

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.mocked(moveScreenReaderFocus).mockClear();
  shell.systemBack.length = 0;
  Object.assign(shell, { layout: 'phone', stacked: false, textScale: 1, room: 0 });
  Object.assign(page, {
    list: null,
    landings: [],
    revealed: [],
    said: [],
    holds: null,
    toEvents: 0,
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, language: Language = 'en', layout: Layout = 'phone') => {
  shell.layout = layout;
  act(() =>
    root.render(<AddGuestScreen key={`${state}.${language}`} state={state} language={language} />),
  );
};
const openList = (event: string, language: Language = 'en') =>
  act(() =>
    root.render(
      <GuestListRoute key={event} state="top" event={event} filter={null} language={language} />,
    ),
  );
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

function get(testID: string): HTMLElement {
  const found = find(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

function list(): ListProps {
  if (page.list == null) throw new Error('The list is not drawn.');

  return page.list;
}

const press = (testID: string) => act(() => get(testID).click());
/** A finger comes down on it, whoever takes it. */
const touch = (testID: string) =>
  act(() => void get(testID).dispatchEvent(new Event('touchstart', { bubbles: true })));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** The same, with what the phone answers about its screen reader. */
const settled = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const spaced = (words: string) => words.replaceAll('\u00a0', ' ');
const wordsOf = (testID: string) => get(testID).textContent?.replaceAll('\u00a0', ' ');
const stands = () => ({ choice: list().view.choice, typed: list().view.typed });
const plus = () => act(() => list().onElse(WORDS.add));
const type = (words: string) =>
  act(() => {
    const field = get(`${FORM}.name`);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const add = (name: string) => {
  if (find(FORM) == null) plus();
  type(name);
  press(`${FORM}.add`);
  if (find(`${ASK}.anyway`) != null) press(`${ASK}.anyway`);
  wait(ANSWER_MS);
};
const leave = () => {
  press(`${FORM}.cancel`);
  press(`${ASK}.leave`);
};
const called = (name: string, event: string = LONG_LIST.id) =>
  (guestsIn(visitNow(), event) ?? []).filter((one) => one.name === name);

describe('the guest just added (AD-04)', () => {
  it.each(['phone', 'portrait', 'landscape'] as const)(
    'is confirmed ahead of the rows with one way on, for as long as it takes: %s',
    (layout) => {
      draw('filled', 'en', layout);
      expect(list().totals).toEqual(BEFORE);
      const { invited } = list().counts;
      press(`${FORM}.add`);
      wait(1);
      vi.mocked(moveScreenReaderFocus).mockClear();
      wait(ANSWER_MS);

      expect(find(FORM)).toBeNull();
      expect(wordsOf(ADDED)).toBe('Added Kelechi Nwosu and 2 companions.Show on guest list');
      expect(get(SHOW).getAttribute('aria-label')).toBe('Show Kelechi Nwosu on the guest list');
      expect(find('demo.addingGuests.toast')).toBeNull();
      expect([list().totals, list().counts.invited]).toEqual([AFTER, invited]);
      expect(page.said).toEqual(['Added Kelechi Nwosu and 2 companions.']);
      expect(list().returned).toBeNull();
      wait(600_000);
      expect(moveScreenReaderFocus).not.toHaveBeenCalled();
      expect(find(ADDED)).not.toBeNull();
    },
  );

  it('is brought into view as the list opens again, once', () => {
    draw('filled');
    press(`${FORM}.add`);
    wait(ANSWER_MS);

    expect(page.landings).toHaveLength(1);
    expect(page.landings[0]?.through.current).toBe(get(SHOW));
  });

  it('stays through a search, a filter and another form opened and closed', () => {
    draw('addedTwo');
    act(() => list().onTyped('zz'));
    act(() => list().onChoice('coming'));
    plus();
    press(`${FORM}.cancel`);

    expect(stands()).toEqual({ choice: 'coming', typed: 'zz' });
    expect(find(ADDED)).not.toBeNull();
  });

  it('gives way to the next guest, and goes as Guests is left', () => {
    draw('addedTwo');
    add('Ruth Example');
    expect(wordsOf(`${ADDED}.title`)).toBe('Ruth Example added.');
    expect(host.querySelectorAll(`[data-testid="${ADDED}"]`)).toHaveLength(1);
    expect(page.said.at(-1)).toBe('Ruth Example added.');

    act(() => shell.toFront());
    expect(find(ADDED)).toBeNull();
  });

  it('is said again for a second guest of the same name', () => {
    draw('blank');
    add('Ruth Example');
    add('Ruth Example');

    expect(page.said).toEqual(['Ruth Example added.', 'Ruth Example added.']);
  });

  it.each([
    [
      'added',
      [
        ['Kelechi Nwosu added.', 'Show on guest list'],
        ['Se ha añadido a Kelechi Nwosu.', 'Ver en la lista'],
        ['Kelechi Nwosu est maintenant sur la liste.', 'Voir dans la liste'],
        ['Kelechi Nwosu está agora na lista.', 'Ver na lista'],
      ],
    ],
    [
      'addedOne',
      [
        ['Added Kelechi Nwosu and 1 companion.', 'Show on guest list'],
        ['Se ha añadido a Kelechi Nwosu y a 1 acompañante.', 'Ver en la lista'],
        ['Vous avez ajouté Kelechi Nwosu et 1 accompagnant.', 'Voir dans la liste'],
        ['Adicionou Kelechi Nwosu e 1 acompanhante.', 'Ver na lista'],
      ],
    ],
    [
      'addedTwo',
      [
        ['Added Kelechi Nwosu and 2 companions.', 'Show on guest list'],
        ['Se ha añadido a Kelechi Nwosu y a 2 acompañantes.', 'Ver en la lista'],
        ['Vous avez ajouté Kelechi Nwosu et 2 accompagnants.', 'Voir dans la liste'],
        ['Adicionou Kelechi Nwosu e 2 acompanhantes.', 'Ver na lista'],
      ],
    ],
  ] as const)('says who came with them in each language: %s', (state, words) => {
    LANGUAGES.forEach((language, at) => {
      draw(state, language);

      expect([wordsOf(`${ADDED}.title`), wordsOf(SHOW)]).toEqual(words[at]);
    });
  });

  it('names the guest where the screen reader reads its way on', () => {
    const read = LANGUAGES.map((language) => {
      draw('addedTwo', language);

      return get(SHOW).getAttribute('aria-label');
    });

    expect(read).toEqual([
      'Show Kelechi Nwosu on the guest list',
      'Ver a Kelechi Nwosu en la lista',
      'Voir Kelechi Nwosu dans la liste',
      'Ver Kelechi Nwosu na lista',
    ]);
  });
});

describe('Show on guest list (AD-04)', () => {
  const NAME = 'Dr Emeka Nwosu';

  it('opens the one just added and not the other of the same name, out of a filter that hides them', () => {
    draw('blank');
    press(`${FORM}.cancel`);
    act(() => list().onChoice('coming'));
    act(() => list().onTyped('a'));
    const [first] = called(NAME);
    add(NAME);
    const both = called(NAME);
    const mine = both.find((one) => one.id !== first?.id);
    if (first == null || mine == null) throw new Error('There are not two of them.');

    expect(both).toHaveLength(2);
    expect(stands()).toEqual({ choice: 'coming', typed: 'a' });
    expect(list().view.rows.some(({ guest }) => guest.id === mine.id)).toBe(false);
    press(SHOW);

    expect(stands()).toEqual({ choice: 'all', typed: '' });
    expect(list().returned).toEqual({ guest: mine.id, leads: true });
    expect(list().pressed.get(first.id)).toBeUndefined();
    expect(find(ADDED)).toBeNull();
    expect(list().inHand).toBeNull();
  });

  it('keeps a search and a filter that have the guest, and opens who comes with them', () => {
    draw('addedTwo');
    act(() => list().onChoice('notYetInvited'));
    act(() => list().onTyped('kelechi'));
    const resets = list().resets;
    press(SHOW);
    const [mine] = called('Kelechi Nwosu');

    expect(stands()).toEqual({ choice: 'notYetInvited', typed: 'kelechi' });
    expect(list().resets).toBe(resets);
    expect(list().returned?.guest).toBe(mine?.id);
    expect(list().pressed.get(mine?.id ?? '')).toBe(true);
  });

  it('clears a search that finds only who comes with them', () => {
    draw('addedTwo');
    act(() => list().onTyped('obinna'));
    const [mine] = called('Kelechi Nwosu');
    const row = () => list().view.rows.find(({ guest }) => guest.id === mine?.id);
    expect(row()?.own).toBe(false);
    press(SHOW);

    expect(stands()).toEqual({ choice: 'all', typed: '' });
    expect(row()?.own).toBe(true);
    expect(list().returned).toEqual({ guest: mine?.id, leads: true });
    expect(list().pressed.get(mine?.id ?? '')).toBe(true);
  });

  it('reads the list again and goes to its heading where the guest has gone since', () => {
    draw('addedTwo');
    const [mine] = called('Kelechi Nwosu');
    const others = (guestsIn(visitNow(), LONG_LIST.id) ?? []).filter((one) => one !== mine);
    act(() => keepVisit(relisted(visitNow(), LONG_LIST.id, others)));
    const opened = [...list().pressed];
    const title = { current: {} };
    Object.assign(list().titleRef ?? {}, title);
    press(SHOW);

    expect([find(ADDED), list().refreshing, list().returned]).toEqual([null, true, null]);
    wait(ANSWER_MS);
    expect(list().refreshing).toBe(false);
    expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(title.current);
    expect([...list().pressed]).toEqual(opened);
  });
});

describe('a save left before it was confirmed (AD-03)', () => {
  const unsure = () => visitNow().unsure[LONG_LIST.id] ?? [];

  it('stands on Guests with who it was for, and sends nothing', () => {
    draw('unconfirmed');
    leave();

    expect(find(FORM)).toBeNull();
    expect(wordsOf(UNSURE)).toBe(
      'Soirely could not confirm a save.Kelechi Nwosu and 2 companions · Sent at 09:41Check now',
    );
    expect(host.textContent).not.toMatch(/Auntie|example\.com|7700|Obinna|band/u);
    expect(page.said).toEqual([
      'Soirely could not confirm a save. Kelechi Nwosu and 2 companions · Sent at 09:41',
    ]);
    expect(page.landings).toHaveLength(1);
    expect(list().totals).toEqual(BEFORE);
    wait(600_000);
    expect(list().totals).toEqual(BEFORE);
  });

  it('is kept once its page has gone, and nothing is left of a form only filled in', () => {
    draw('unconfirmed');
    leave();
    act(() => root.render(null));
    expect(unsure()).toHaveLength(1);

    draw('filled');
    press(`${FORM}.cancel`);
    press(`${ASK}.discard`);
    expect(unsure()).toHaveLength(0);
  });

  it('is asked about once however often Check now is pressed, and is then found added, once', () => {
    draw('left');
    press(ACT);
    press(ACT);
    expect(wordsOf(ACT)).toBe('Checking…');
    wait(ANSWER_MS);
    expect(wordsOf(UNSURE)).toMatch(
      /Sent at 09:32Checked at 09:41\. Still unconfirmed\.Check again$/u,
    );
    expect(list().totals).toEqual(BEFORE);
    press(ACT);
    wait(ANSWER_MS);

    expect(find(UNSURE)).toBeNull();
    expect(wordsOf(`${ADDED}.title`)).toBe('Added Kelechi Nwosu and 2 companions.');
    expect(list().totals).toEqual(AFTER);
    expect(called('Kelechi Nwosu')).toHaveLength(1);
    wait(ANSWER_MS);
    expect(list().totals).toEqual(AFTER);
    press(SHOW);
    expect(list().returned?.guest).toBe(called('Kelechi Nwosu')[0]?.id);
  });

  it.each([
    ['Guests', () => <AddingGuestsScreen state="top" language="en" />],
    ['a form', () => <AddGuestScreen state="companion" language="en" />],
  ])(
    'is confirmed on the page in front, with %s of the same event open behind it',
    (_what, Before) => {
      const pages = (front: ReactNode) =>
        act(() =>
          root.render(
            <>
              <PageBehind.Provider value={front != null}>
                <Before />
              </PageBehind.Provider>
              <section>{front}</section>
            </>,
          ),
        );
      const front = (testID: string) =>
        host.querySelector<HTMLElement>(`section [data-testid="${testID}"]`);
      pages(null);
      pages(<AddGuestScreen state="leftReopened" language="en" />);
      const check = () => {
        act(() => front(ACT)?.click());
        wait(ANSWER_MS);
      };
      check();
      check();

      expect(front(UNSURE)).toBeNull();
      expect(front(`${ADDED}.title`)?.textContent).toBe('Added Kelechi Nwosu and 2 companions.');
      expect(called('Kelechi Nwosu')).toHaveLength(1);
    },
  );

  it('is found by itself where the link opens on Checking', () => {
    draw('leftChecking');
    wait(ANSWER_MS);
    expect(find(ADDED)).toBeNull();
    wait(OPENED_WAIT_MS);

    expect(find(ADDED)).not.toBeNull();
  });

  it('offers a fresh form once it is found not added', () => {
    draw('leftUnknown');
    expect(wordsOf(UNSURE)).toMatch(/Checked at 09:38\. Still unconfirmed\.Check again$/u);
    press(ACT);
    wait(ANSWER_MS);
    expect(wordsOf(UNSURE)).toBe(
      'Kelechi Nwosu was not added.Sent at 09:32. Nothing was saved.Add guest',
    );
    press(ACT);

    expect(find(UNSURE)).toBeNull();
    expect((get(`${FORM}.name`) as HTMLInputElement).value).toBe('');
    expect(list().totals).toEqual(BEFORE);
  });

  it('is not read out again as the next guest is added', () => {
    draw('unconfirmed');
    leave();
    add('Ruth Example');

    expect(find(UNSURE)).not.toBeNull();
    expect(page.said.slice(1)).toEqual(['Ruth Example added.']);
  });

  it('leaves another as it was, the last one sent first', () => {
    draw('left');
    plus();
    type('Ruth Example');
    press(`${FORM}.cancel`);
    press(`${ASK}.discard`);
    const [kelechi] = unsure();
    if (kelechi == null || !('sent' in kelechi)) throw new Error('Nothing was left.');
    const ruth = {
      ...kelechi,
      sent: { ...kelechi.sent, key: 'ruth', draft: { ...kelechi.sent.draft, fullName: 'Ruth' } },
    };
    act(() => keepVisit({ ...visitNow(), unsure: { [LONG_LIST.id]: [ruth, kelechi] } }));
    const lines = () =>
      [...host.querySelectorAll(`[data-testid="${UNSURE}"]`)].map((one) =>
        one.textContent?.replaceAll('\u00a0', ' '),
      );
    expect(lines().map((one) => /\.(\w+)/u.exec(one ?? '')?.[1])).toEqual(['Ruth', 'Kelechi']);
    press(ACT);

    expect(lines().map((one) => /Check(?:ing…| \w+)$/u.exec(one ?? '')?.[0])).toEqual([
      'Checking…',
      'Check now',
    ]);
  });

  it.each([
    [
      'leftAlone',
      [
        'Kelechi Nwosu · Sent at 09:32',
        'Kelechi Nwosu · Envío a las 09:32',
        'Kelechi Nwosu · Envoi à 09:32',
        'Kelechi Nwosu · Envio às 09:32',
      ],
    ],
    [
      'leftOne',
      [
        'Kelechi Nwosu and 1 companion · Sent at 09:32',
        'Kelechi Nwosu y 1 acompañante · Envío a las 09:32',
        'Kelechi Nwosu et 1 accompagnant · Envoi à 09:32',
        'Kelechi Nwosu e 1 acompanhante · Envio às 09:32',
      ],
    ],
    [
      'left',
      [
        'Kelechi Nwosu and 2 companions · Sent at 09:32',
        'Kelechi Nwosu y 2 acompañantes · Envío a las 09:32',
        'Kelechi Nwosu et 2 accompagnants · Envoi à 09:32',
        'Kelechi Nwosu e 2 acompanhantes · Envio às 09:32',
      ],
    ],
    [
      'leftRefused',
      [
        'Kelechi Nwosu was not added.Sent at 09:32. Nothing was saved.Add guest',
        'No se ha añadido a Kelechi Nwosu.Envío a las 09:32. No se ha guardado nada.Añadir invitado',
        'Ajout non effectué pour Kelechi Nwosu.Envoi à 09:32. Rien n’a été enregistré.Ajouter un invité',
        'Não foi possível adicionar Kelechi Nwosu.Envio às 09:32. Nada foi guardado.Adicionar convidado',
      ],
    ],
  ] as const)('says it in each language: %s', (state, lines) => {
    LANGUAGES.forEach((language, at) => {
      draw(state, language);

      expect(wordsOf(UNSURE)).toContain(lines[at]);
    });
  });

  it('says in each language that a save could not be confirmed', () => {
    const titles = LANGUAGES.map((language) => {
      draw('left', language);

      return wordsOf(UNSURE)?.split('Kelechi')[0];
    });

    expect(titles).toEqual([
      'Soirely could not confirm a save.',
      'Soirely no ha podido confirmar si se han guardado los datos.',
      'Soirely n’a pas pu confirmer un ajout.',
      'A Soirely não conseguiu confirmar se os dados foram guardados.',
    ]);
  });

  it('keeps the time whole on its line, and only the dot with its word at the accessibility sizes', () => {
    draw('leftLongest');
    expect(get(UNSURE).textContent).toContain(
      'Chief Mrs Folasade Okonkwo-Williams and 2 companions ·\u00a0Sent\u00a0at\u00a009:32',
    );
    shell.stacked = true;
    draw('left');

    expect(get(UNSURE).textContent).toContain(
      'Kelechi Nwosu and 2 companions ·\u00a0Sent at\u00a009:32',
    );
  });
});

describe('Android’s Back with the form over the list (OV-44)', () => {
  const systemBack = () => act(() => void shell.systemBack.at(-1)?.());

  it.each([
    ['the visit is as it was', () => undefined],
    ['another demo has begun its own', () => keepVisit(begun('setup'))],
  ])('asks about a guest typed in as the page comes back where %s', (_, meanwhile) => {
    draw('blank');
    type('Ruth Example');
    act(meanwhile);
    act(() => shell.toFront());
    systemBack();

    expect(find(ASK)).not.toBeNull();
    expect(page.toEvents).toBe(0);
  });

  it('goes to Events again once the form is closed', () => {
    draw('blank');
    press(`${FORM}.cancel`);
    systemBack();

    expect(page.toEvents).toBe(1);
  });
});

describe('a list with nobody on it yet', () => {
  it('shows its guests once a save is found', () => {
    act(() => root.render(<AddingGuestsScreen state="unsure-empty" language="en" />));
    expect(list().empty).toBe(true);
    for (let turn = 0; turn < 2; turn += 1) {
      press(ACT);
      wait(ANSWER_MS);
    }

    expect([list().empty, list().totals.guests]).toEqual([false, 6]);
  });
});

describe('an event’s own list', () => {
  beforeEach(() => keepVisit(begun('day')));

  const other = () => {
    const one = listedIn(visitNow()).find(({ told }) => told.event.id !== WEDDING);
    if (one == null) throw new Error('The visit has one event.');

    return one.told.event.id;
  };

  it('confirms who is added to it, and shows them there', () => {
    openList(WEDDING);
    add('Ama Rivers');
    expect(wordsOf(`${ADDED}.title`)).toBe('Ama Rivers added.');
    press(SHOW);

    expect(list().returned?.guest).toBe(called('Ama Rivers', WEDDING)[0]?.id);
  });

  it('has its own notices, and none of another event’s', () => {
    draw('unconfirmed');
    leave();
    const [left] = visitNow().unsure[LONG_LIST.id] ?? [];
    if (left == null) throw new Error('Nothing was left.');
    keepVisit({ ...begun('day'), unsure: { [WEDDING]: [left] } });
    openList(WEDDING);
    expect(find(UNSURE)).not.toBeNull();
    add('Ama Rivers');

    openList(other());
    expect([find(UNSURE), find(ADDED)]).toEqual([null, null]);
    openList(WEDDING);
    expect([find(UNSURE) != null, find(ADDED)]).toEqual([true, null]);
  });
});

const notices = () =>
  [...host.querySelectorAll<HTMLElement>(`[data-testid="${UNSURE}"]`)].map((one) =>
    one.textContent?.replaceAll('\u00a0', ' '),
  );
const actions = () => [...host.querySelectorAll<HTMLElement>(`[data-testid="${ACT}"]`)];
const pressAt = (at: number) => act(() => actions()[at]?.click());
const drawList = (state: ListState, language: Language = 'en', layout: Layout = 'phone') => {
  shell.layout = layout;
  act(() =>
    root.render(
      <AddingGuestsScreen key={`${state}.${language}`} state={state} language={language} />,
    ),
  );
};
const yesterday = (words: string) => words.replace(/(?<=[Ss]ent )at/u, 'yesterday at');
/** Every save whose day is up in these states was sent the day before. */
const past = (summary: string) =>
  `Soirely could not confirm this save.${yesterday(summary)}Check the guest list before adding anyone again.Dismiss`;
const asks = (summary: string) => `Soirely could not confirm a save.${summary}Check now`;
const PASTED = '12 guests from a pasted list, sent at 09:38.';
const CONTACTS = '5 guests from contacts, sent at 09:32.';
const BEFORE_THAT = '5 guests from contacts, sent at 09:25.';
const NAMED = 'Kelechi Nwosu and 2 companions · Sent at 09:32';
const NAMELESS = 'Add guest · 2 companions · Sent at 09:32';
const TAP_OVER_MS = 500;

describe('two saves nobody confirmed, on one list (99 to 106)', () => {
  it.each([
    ['unsure-past', [past(PASTED), past(CONTACTS)], 1000],
    ['unsure-past-one', [past(CONTACTS)], 1000],
    ['unsure-guest-and-list', [asks(NAMED), asks(BEFORE_THAT)], 999],
    ['unsure-guest-and-list-past', [past(NAMELESS), past(BEFORE_THAT)], 999],
    ['unsure-empty-guest-and-list', [asks(NAMED), asks(BEFORE_THAT)], 0],
    ['unsure-empty-guest-and-list-past', [past(NAMELESS), past(BEFORE_THAT)], 0],
    ['unsure-empty-past-one', [past(BEFORE_THAT)], 0],
    ['unsure-next-day', [asks(yesterday(NAMED)), past(BEFORE_THAT)], 999],
    ['unsure-past-offline', [past(PASTED), past(CONTACTS)], 1000],
  ] as const)('has each as it is drawn: %s', (state, drawn, guests) => {
    for (const layout of ['phone', 'portrait', 'landscape'] as const) {
      drawList(state, 'en', layout);

      expect(notices()).toEqual(drawn);
      expect([list().totals.guests, list().empty]).toEqual([guests, guests === 0]);
      expect(list().event?.name ?? null).toBe(layout === 'landscape' ? null : LONG_LIST.name);
      act(() => root.render(null));
    }
  });

  it.each([
    ['unsure-guest-and-list', { phone: 'under', portrait: 'beside', landscape: 'beside' }],
    ['unsure-guest-and-list-past', { phone: 'under', portrait: 'under', landscape: 'beside' }],
  ] as const)('has its button under its words or beside them: %s', (state, places) => {
    for (const layout of ['phone', 'portrait', 'landscape'] as const) {
      drawList(state, 'en', layout);
      const beside = actions().map((one) => one.parentElement?.dataset.testid === UNSURE);

      expect(beside).toEqual(Array(2).fill(places[layout] === 'beside'));
      expect(actions().map((one) => one.dataset.set)).toEqual(
        Array(2).fill(places[layout] === 'beside' ? 'center' : 'flex-start'),
      );
    }
  });

  it.each([
    ['unsure-guest-and-list', { phone: [8, 8], portrait: [16, -4], landscape: [16, -4] }],
    ['unsure-empty-guest-and-list', { phone: [12, 12], portrait: [10, 16], landscape: [10, 16] }],
  ] as const)('stands as far from what is over and under it as is drawn: %s', (state, room) => {
    for (const layout of ['phone', 'portrait', 'landscape'] as const) {
      drawList(state, 'en', layout);
      const { over, under } = find(UNSURE)?.parentElement?.dataset ?? {};

      expect([over, under].map(Number)).toEqual(room[layout]);
    }
  });

  it.each([
    ['en', 'sent yesterday at\u00a009:25.', 'sent yesterday at\u00a009:25.'],
    ['es', 'Envío ayer a las\u00a009:25.', 'Envío ayer a\u00a0las\u00a009:25.'],
    ['fr', 'Envoi hier à\u00a009:25.', 'Envoi hier à\u00a009:25.'],
    ['pt', 'Envio ontem às\u00a009:25.', 'Envio ontem às\u00a009:25.'],
  ] as const)(
    'never leaves the hour on a line alone, whatever the size of the text, in %s',
    (language, grown, kept) => {
      drawList('unsure-guest-and-list-past', language);
      const batch = () => [...host.querySelectorAll(`[data-testid="${UNSURE}"]`)][1]?.textContent;
      expect(batch()).toContain(kept);
      act(() => root.render(null));
      shell.stacked = true;
      drawList('unsure-guest-and-list-past', language);

      expect(batch()).toContain(grown);
    },
  );

  it('is called by what its button does and which save that is', () => {
    drawList('unsure-guest-and-list');
    const waiting = actions().map((one) => one.getAttribute('aria-label'));
    drawList('unsure-guest-and-list-past');

    expect(waiting).toEqual([
      'Check now, Kelechi Nwosu and 2 companions, sent at 09:32',
      'Check now, 5 guests from contacts, sent at 09:25',
    ]);
    expect(actions().map((one) => one.getAttribute('aria-label'))).toEqual([
      'Dismiss, Add guest, 2 companions, sent yesterday at 09:32',
      'Dismiss, 5 guests from contacts, sent yesterday at 09:25',
    ]);
  });

  it.each([
    ['en', 'notice 1 of 2', 'notice 2 of 2'],
    ['es', 'aviso 1 de 2', 'aviso 2 de 2'],
    ['fr', 'avis 1 sur 2', 'avis 2 sur 2'],
    ['pt', 'aviso 1 de 2', 'aviso 2 de 2'],
  ] as const)(
    'is told from one called the same by where it stands, aloud only and until that one goes, in %s',
    (language, first, second) => {
      const called = () => actions().map((one) => one.getAttribute('aria-label') ?? '');
      drawList('unsure-matching-past', language);
      const [name] = (called()[0] ?? '').split(`, ${first}`);
      expect(called()).toEqual([`${name}, ${first}`, `${name}, ${second}`]);
      expect(notices().join(' ')).not.toContain(first);
      pressAt(0);

      expect(called()).toEqual([name]);
    },
  );

  it('is told from no other once one of the two is being checked, and again after', () => {
    const called = () => actions().map((one) => one.getAttribute('aria-label'));
    drawList('unsure-matching');
    pressAt(1);
    expect(called()).toEqual([
      'Check now, 5 guests from contacts, sent at 09:25',
      'Checking…, 5 guests from contacts, sent at 09:25',
    ]);
    wait(ANSWER_MS);
    pressAt(0);
    wait(ANSWER_MS);

    expect(called()).toEqual([
      'Check again, 5 guests from contacts, sent at 09:25, notice 1 of 2',
      'Check again, 5 guests from contacts, sent at 09:25, notice 2 of 2',
    ]);
  });

  it('stands under the band where the list is offline', () => {
    const asOf = (['unsure-past-offline', 'unsure-past'] as const).map((state) => {
      drawList(state);

      return visitNow().events[LONG_LIST.id]?.told.offlineAsOf;
    });

    expect(asOf).toEqual(['09:36', null]);
  });

  it('checks one and leaves the other as it was', () => {
    drawList('unsure-guest-and-list');
    pressAt(1);
    expect(actions().map((one) => one.textContent)).toEqual(['Check now', 'Checking…']);
    wait(ANSWER_MS);

    expect(notices()).toEqual([
      asks(NAMED),
      `Soirely could not confirm a save.${BEFORE_THAT}Checked at 09:41. Still unconfirmed.Check again`,
    ]);
    expect(actions()[1]?.getAttribute('aria-label')).toBe(
      'Check again, 5 guests from contacts, sent at 09:25',
    );
  });

  it('is on its own event and no other', () => {
    drawList('unsure-guest-and-list-past');
    openList(WEDDING);

    expect(list().totals.guests).toBeGreaterThan(0);
    expect(notices()).toEqual([]);
  });
});

describe('Dismiss (99 to 106)', () => {
  const heading = () => {
    const title = { current: {} };
    Object.assign(list().titleRef ?? {}, title);

    return title.current;
  };

  it.each([
    [
      'the first, then the other',
      0,
      past(CONTACTS),
      'Dismiss, 5 guests from contacts, sent yesterday at 09:32',
    ],
    [
      'the last, then the other',
      1,
      past(PASTED),
      'Dismiss, 12 guests from a pasted list, sent yesterday at 09:38',
    ],
  ])('takes its own away and goes to the one that is left: %s', (_order, at, left, name) => {
    drawList('unsure-past');
    pressAt(at);
    expect(notices()).toEqual([left]);
    wait(TAP_OVER_MS);

    expect(page.said.map(spaced)).toEqual([
      left
        .replace(/Dismiss$/u, '')
        .replaceAll('.', '. ')
        .trim(),
    ]);
    expect(actions()[0]?.getAttribute('aria-label')).toBe(name);
    expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(actions()[0]);
    expect(page.revealed.map(({ through }) => through.current)).toEqual([actions()[0]]);

    const title = heading();
    pressAt(0);
    wait(TAP_OVER_MS);
    expect(notices()).toEqual([]);
    expect(list().notices).toBeNull();
    expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(title);
    expect(page.said).toHaveLength(1);
  });

  it('goes nowhere again when the list is drawn again', () => {
    drawList('unsure-next-day');
    pressAt(1);
    wait(TAP_OVER_MS);
    const [action] = actions();
    expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(action);
    vi.mocked(moveScreenReaderFocus).mockClear();
    add('Ruth Example');
    wait(TAP_OVER_MS);

    expect(notices()).toEqual([asks(yesterday(NAMED))]);
    expect(actions()[0]).not.toBe(action);
    expect(page.said.slice(1)).toEqual(['Ruth Example added.']);
    expect(moveScreenReaderFocus).not.toHaveBeenCalledWith(actions()[0]);
  });

  it('takes one away however fast it is pressed, and nothing under it is pressed either', () => {
    drawList('unsure-past');
    expect(list().tapGoesOn()).toBe(false);
    pressAt(0);
    for (let more = 0; more < 4; more += 1) {
      wait(TAP_OVER_MS - 100);
      pressAt(0);
      expect(list().tapGoesOn()).toBe(true);
    }
    expect(notices()).toEqual([past(CONTACTS)]);

    wait(TAP_OVER_MS);
    expect(list().tapGoesOn()).toBe(false);
    pressAt(0);
    expect(notices()).toEqual([]);
  });

  it('counts the rest of the tap from when the list is drawn without the notice (AD-13)', () => {
    drawList('unsure-past');
    page.drawsFor = 400;
    pressAt(0);
    wait(280);
    pressAt(0);
    expect(notices()).toEqual([past(CONTACTS)]);

    wait(TAP_OVER_MS);
    pressAt(0);
    expect(notices()).toEqual([]);
  });

  it('counts a tap that lands between two notices', () => {
    drawList('unsure-past');
    pressAt(0);
    wait(380);
    touch('list');
    wait(360);
    touch(ACT);
    pressAt(0);
    expect(notices()).toEqual([past(CONTACTS)]);

    wait(TAP_OVER_MS);
    touch(ACT);
    pressAt(0);
    expect(notices()).toEqual([]);
  });

  it('does not start a check with the rest of the tap', () => {
    drawList('unsure-next-day');
    act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, '2026-10-24T08:26:30Z')));
    pressAt(1);
    pressAt(0);
    expect(notices()).toEqual([asks(yesterday(NAMED))]);

    wait(TAP_OVER_MS);
    pressAt(0);
    expect(actions()[0]?.textContent).toBe('Checking…');
  });

  it('leaves the empty list as it was before any save', () => {
    drawList('unsure-empty-guest-and-list-past');
    pressAt(0);
    wait(TAP_OVER_MS);
    pressAt(0);

    expect([list().empty, list().notices]).toEqual([true, null]);
  });

  it('comes whole into view where a keyboard’s focus reaches it', () => {
    drawList('unsure-past-offline');
    act(() => actions()[1]?.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));

    expect(page.revealed.map(({ through }) => through.current)).toEqual([actions()[1]]);
  });
});

describe('the day after a save (99 to 106)', () => {
  it('turns each on its own minute while Guests is open, a check under way or not', async () => {
    drawList('unsure-day-passes');
    expect(actions().map((one) => one.textContent)).toEqual(['Check now', 'Checking…']);
    await settled(8_000);
    expect(notices()).toEqual([asks(yesterday(NAMED)), past(BEFORE_THAT)]);
    expect(page.said).toEqual([
      'Soirely could not confirm this save. 5 guests from contacts, sent yesterday at 09:25. Check the guest list before adding anyone again.',
    ]);
    await settled(OPENED_WAIT_MS - 8_000);
    expect(notices()).toEqual([asks(yesterday(NAMED)), past(BEFORE_THAT)]);

    await settled(20_000 - OPENED_WAIT_MS);
    expect(notices()).toEqual([past(NAMELESS), past(BEFORE_THAT)]);
    expect(host.innerHTML).not.toContain('Kelechi');
    expect(page.said.slice(1)).toEqual([
      'Soirely could not confirm this save. Add guest, 2 companions, sent yesterday at 09:32. Check the guest list before adding anyone again.',
    ]);
    expect(list().totals.guests).toBe(999);
  });

  it('is checked until its own day is up, and then not', () => {
    drawList('unsure-next-day');
    pressAt(0);
    wait(ANSWER_MS);
    expect(notices()[0]).toContain('Checked at 09:26. Still unconfirmed.Check again');

    act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, '2026-10-24T08:32:00Z')));
    expect(notices()).toEqual([past(NAMELESS), past(BEFORE_THAT)]);
  });

  it('has nothing left to say once Guests is left, and what can still be checked stays', () => {
    drawList('unsure-next-day');
    act(() => shell.toFront());

    expect(notices()).toEqual([asks(yesterday(NAMED))]);
  });

  it.each([
    ['cancelled', () => press(`${FORM}.cancel`), 999],
    ['added from', () => add('Ruth Example'), 1000],
  ] as const)(
    'has nothing left to say once Add guest is opened over Guests and %s',
    (_name, closes, guests) => {
      drawList('unsure-next-day');
      plus();
      closes();

      expect(find(FORM)).toBeNull();
      expect(notices()).toEqual([asks(yesterday(NAMED))]);
      expect(list().totals.guests).toBe(guests);
    },
  );

  it.each([
    ['cancelled', () => press(`${FORM}.cancel`)],
    ['added from', () => add('Ruth Example')],
  ] as const)('says nothing of a day that ended under Add guest, %s', (_name, closes) => {
    drawList('unsure-guest-and-list');
    plus();
    act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, '2026-10-25T08:26:30Z')));
    closes();

    expect(notices()).toEqual([asks(yesterday(NAMED))]);
  });

  const openGuest = () => {
    const guest = list().view.rows[0]?.guest;
    if (guest == null) throw new Error('Nobody is on the list.');
    act(() => list().onOpen(guest, null));
  };
  const systemBack = () => act(() => void shell.systemBack.at(-1)?.());

  it.each([
    ['phone', 1, [asks(yesterday(NAMED))]],
    ['portrait', 1, [asks(yesterday(NAMED))]],
    ['landscape', 2, [asks(yesterday(NAMED))]],
    ['landscape', 1, [asks(yesterday(NAMED)), past(BEFORE_THAT)]],
  ] as const)(
    'has nothing left to say once a guest’s page took the list’s place, and stays where it stood beside: %s, text ×%d',
    (layout, scale, left) => {
      shell.textScale = scale;
      drawList('unsure-next-day', 'en', layout);
      openGuest();
      systemBack();

      expect(notices()).toEqual(left);
      expect(page.toEvents).toBe(0);
    },
  );

  it('says nothing of a day that ended under a guest’s page', () => {
    drawList('unsure-guest-and-list');
    openGuest();
    act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, '2026-10-25T08:26:30Z')));
    systemBack();

    expect(notices()).toEqual([asks(yesterday(NAMED))]);
    expect(page.said).toEqual([]);
  });

  it('is what the next link opens on, however the last list was left', () => {
    drawList('unsure-past');
    drawList('unsure-guest-and-list-past');

    expect(notices()).toEqual([past(NAMELESS), past(BEFORE_THAT)]);
  });
});

describe('a save read on another day than it was sent (AD-08)', () => {
  const shown = () => notices().map((one) => one?.replace(/^.*?(?:save|added)\./u, ''));
  const names = () => actions().map((one) => one.getAttribute('aria-label'));
  const GUIDE = 'Check the guest list before adding anyone again.';
  const GUEST = 'Add guest · 2 companions · Sent';
  const DR = 'Dr. Oluwakemi Adebola Adebayo and 2 companions';
  const whole = () => find(`${UNSURE}.whole`);
  const pressDown = () =>
    act(() => void actions()[0]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));

  it.each([
    [
      'day-list',
      [
        '5 guests from contacts, sent yesterday at 09:25.Checked at 09:24. Still unconfirmed.Check again',
      ],
    ],
    ['day-list-unchecked', ['5 guests from contacts, sent yesterday at 09:25.Check now']],
    ['day-list-date', [`5 guests from contacts, sent on 24 Oct 2026 at 09:25.${GUIDE}Dismiss`]],
    ['day-guest-sent', ['Kelechi Nwosu and 2 companions · Sent at 09:25Check now']],
    ['day-guest-midnight', ['Kelechi Nwosu and 2 companions · Sent yesterday at 09:25Check now']],
    [
      'day-guest-checked',
      [
        'Kelechi Nwosu and 2 companions · Sent yesterday at 09:25Checked at 09:10. Still unconfirmed.Check again',
      ],
    ],
    ['day-guest-reopened', [`${GUEST} yesterday at 09:25Check now`]],
    ['day-guest-up', [`${GUEST} yesterday at 09:25${GUIDE}Dismiss`]],
    ['day-guest-date', [`${GUEST} on 24 Oct 2026 at 09:25${GUIDE}Dismiss`]],
    ['day-forward', ['5 guests from contacts, sent yesterday at 23:30.Check now']],
    ['day-forward-date', ['5 guests from contacts, sent on 28 Mar 2026 at 23:30.Check now']],
    ['day-forward-up', [`5 guests from contacts, sent on 28 Mar 2026 at 23:30.${GUIDE}Dismiss`]],
    ['day-back', ['5 guests from contacts, sent at 00:15.Check now']],
    ['day-back-up', [`5 guests from contacts, sent at 00:15.${GUIDE}Dismiss`]],
    [
      'day-elsewhere',
      [
        '5 guests from contacts, sent yesterday at 09:25.Checked at 00:30. Still unconfirmed.Check again',
      ],
    ],
    ['day-pasted-sent', ['12 guests from a pasted list, sent at 09:38.Check now']],
    [
      'day-pasted',
      [
        '12 guests from a pasted list, sent yesterday at 09:38.Checked at 09:24. Still unconfirmed.Check again',
      ],
    ],
    [
      'day-pasted-date',
      [`12 guests from a pasted list, sent on 24 Oct 2026 at 09:38.${GUIDE}Dismiss`],
    ],
    [
      'day-longest-date',
      [`Add guest · 12 companions · Sent on 28 Sept 2026 at 09:25${GUIDE}Dismiss`],
    ],
    [
      'day-two',
      [
        '5 guests from contacts, sent at 08:40.Check now',
        '5 guests from contacts, sent yesterday at 09:25.Check now',
      ],
    ],
    [
      'day-two-past',
      [
        '5 guests from contacts, sent at 09:25.Check now',
        `5 guests from contacts, sent yesterday at 09:25.${GUIDE}Dismiss`,
      ],
    ],
  ] as const)('has each as it is drawn: %s', (state, drawn) => {
    drawList(state);

    expect(shown()).toEqual(drawn);
  });

  it('names each button by its own save, and numbers none that differ', () => {
    const read = (state: ListState) => {
      drawList(state);

      return names();
    };

    expect((['day-two', 'day-two-past'] as const).map(read)).toEqual([
      [
        'Check now, 5 guests from contacts, sent at 08:40',
        'Check now, 5 guests from contacts, sent yesterday at 09:25',
      ],
      [
        'Check now, 5 guests from contacts, sent at 09:25',
        'Dismiss, 5 guests from contacts, sent yesterday at 09:25',
      ],
    ]);
    expect(
      (['day-refused-sent', 'day-refused', 'day-refused-pasted', 'day-refused-guest'] as const).map(
        read,
      ),
    ).toEqual([
      ['Review again, 5 guests from contacts, sent at 09:25'],
      ['Review again, 5 guests from contacts, sent yesterday at 09:25'],
      ['Review again, 12 guests from a pasted list, sent yesterday at 09:38'],
      ['Add guest, Kelechi Nwosu, sent yesterday at 09:25'],
    ]);
  });

  it('turns its words at each midnight and says nothing of it', async () => {
    drawList('day-guest-follows');
    await settled(6_000);
    expect(shown()).toEqual(['Kelechi Nwosu and 2 companions · Sent yesterday at 09:25Check now']);
    expect(page.said).toEqual([]);
    await settled(6_000);
    expect(page.said).toHaveLength(1);
    await settled(6_000);

    expect(shown()).toEqual([`${GUEST} on 24 Oct 2026 at 09:25${GUIDE}Dismiss`]);
    expect(page.said).toHaveLength(1);
  });

  it('lets the name, the last check and the check go at once, and a late answer changes nothing', async () => {
    drawList('day-check-out');
    expect(shown()[0]).toContain('Checked at 09:10. Still unconfirmed.Checking…');
    await settled(8_000);
    const up = [`${GUEST} yesterday at 09:25${GUIDE}Dismiss`];
    expect(shown()).toEqual(up);
    expect(host.innerHTML).not.toMatch(/Kelechi|09:10/u);
    const { unsure } = visitNow();
    await settled(OPENED_WAIT_MS);

    expect(shown()).toEqual(up);
    expect(visitNow().unsure).toBe(unsure);
    expect(page.said).toEqual([
      'Soirely could not confirm this save. Add guest, 2 companions, sent yesterday at 09:25. Check the guest list before adding anyone again.',
    ]);
  });

  describe.each([
    ['guest', 1, 'Kelechi Nwosu'],
    ['list', 5, null],
  ] as const)('an answer that comes once the day is up, to a %s', (whose, added, name) => {
    const other = () => visitNow().unsure[LONG_LIST.id]?.[0];
    const everybody = () => guestsIn(visitNow(), LONG_LIST.id) ?? [];
    const refreshed = async () => {
      act(() => list().pull.onRefresh());
      await settled(ANSWER_MS);
    };

    it.each([
      ['cutoff', 'saved', added],
      ['cutoff', 'refused', 0],
      ['cutoff', 'unknown', 0],
      ['late', 'saved', added],
      ['late', 'refused', 0],
      ['late', 'unknown', 0],
    ] as const)('changes nothing at the %s, %s, until a refresh', async (when, answer, joins) => {
      drawList(`day-${when}-${whose}-${answer}`);
      const beside = other();
      const before = everybody();
      await settled(11_950);
      const up = notices();
      const { unsure } = visitNow();
      const heard = [...page.said];
      const moves = vi.mocked(moveScreenReaderFocus).mock.calls.length;
      expect(up[1]).toMatch(/could not confirm this save\..*Dismiss$/u);
      await settled(OPENED_WAIT_MS);

      expect(notices()).toEqual(up);
      expect(visitNow().unsure).toBe(unsure);
      expect(other()).toBe(beside);
      expect(everybody()).toBe(before);
      expect(page.said).toEqual(heard);
      expect(moveScreenReaderFocus).toHaveBeenCalledTimes(moves);

      await refreshed();
      await refreshed();
      expect(everybody()).toHaveLength(before.length + joins);
      if (name != null) expect(called(name)).toHaveLength(joins);
      expect(notices()).toEqual(up);
    });

    it.each([
      ['saved', added],
      ['refused', 0],
      ['unknown', 0],
    ] as const)('brings no dismissed notice back, %s', async (answer, joins) => {
      drawList(`day-late-${whose}-${answer}`);
      const beside = other();
      const before = everybody();
      await settled(4_000);
      await settled(TAP_OVER_MS);
      pressAt(1);
      await settled(TAP_OVER_MS);
      const left = notices();
      const heard = [...page.said];
      const moves = vi.mocked(moveScreenReaderFocus).mock.calls.length;
      expect(left).toHaveLength(1);
      await settled(OPENED_WAIT_MS);

      expect(notices()).toEqual(left);
      expect(visitNow().unsure[LONG_LIST.id]).toEqual([beside]);
      expect(everybody()).toBe(before);
      expect(page.said).toEqual(heard);
      expect(moveScreenReaderFocus).toHaveBeenCalledTimes(moves);

      await refreshed();
      expect(everybody()).toHaveLength(before.length + joins);
      expect(notices()).toEqual(left);
    });

    const pages = (state: ListState, front: ReactNode) =>
      act(() =>
        root.render(
          <>
            <PageBehind.Provider value={front != null}>
              <AddingGuestsScreen state={state} language="en" />
            </PageBehind.Provider>
            {front}
          </>,
        ),
      );

    it.each([
      ['its day up', false],
      ['its notice dismissed', true],
    ])('is still waited for once Guests is left and come back to, %s', async (_name, dismisses) => {
      const state = `day-late-${whose}-saved` as const;
      pages(state, null);
      const before = everybody();
      await settled(4_000);
      if (dismisses) {
        await settled(TAP_OVER_MS);
        pressAt(1);
      }
      pages(state, <div />);
      await settled(OPENED_WAIT_MS);
      pages(state, null);
      expect(notices()).toHaveLength(1);
      await settled(OPENED_WAIT_MS);
      expect(everybody()).toBe(before);

      await refreshed();
      await refreshed();
      expect(everybody()).toHaveLength(before.length + added);
      expect(notices()).toHaveLength(1);
    });

    it('stays with the visit it was asked in', async () => {
      const state = `day-late-${whose}-saved` as const;
      pages(state, null);
      await settled(OPENED_WAIT_MS);
      pages(state, <AddingGuestsScreen state="top" language="en" />);
      const begunAgain = everybody();
      pages(state, null);
      await refreshed();

      expect(everybody()).toEqual(begunAgain);
    });
  });

  it('moves the screen reader from the check that has gone to the whole notice, once', async () => {
    drawList('day-longest-ends');
    page.holds = actions()[0] ?? null;
    await settled(11_000);

    expect(vi.mocked(moveScreenReaderFocus).mock.calls).toEqual([[whole()]]);
    expect(whole()?.getAttribute('aria-label')).toBe(
      'Soirely could not confirm this save. Add guest, 2 companions, sent yesterday at 09:25. Check the guest list before adding anyone again.',
    );
    expect(page.said).toEqual([]);
    act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, '2026-10-25T23:00:00Z')));
    await settled(1_000);
    expect(shown()[0]).toContain('Sent on 24 Oct 2026 at 09:25');
    expect(moveScreenReaderFocus).toHaveBeenCalledTimes(1);
  });

  it('says one thing for the save it checked, and leaves the focus where it is', async () => {
    drawList('day-longest-again');
    const [button] = actions();
    pressAt(0);
    await settled(ANSWER_MS);

    expect(shown()).toEqual([
      `${DR} · Sent yesterday at 09:25Checked at 09:24. Still unconfirmed.Check again`,
    ]);
    expect(page.said).toEqual(['Checking…', `${DR}, sent yesterday at 09:25. Still unconfirmed.`]);
    expect(actions()[0]).toBe(button);
    expect(moveScreenReaderFocus).not.toHaveBeenCalled();
    expect([page.landings, page.revealed]).toEqual([[], []]);
  });

  it('is not dismissed by a press that began on Check now', async () => {
    drawList('day-guest-follows');
    await settled(11_000);
    pressDown();
    await settled(1_000);
    expect(actions()[0]?.textContent).toBe('Dismiss');
    wait(TAP_OVER_MS);
    pressAt(0);
    expect(notices()).toHaveLength(1);

    wait(TAP_OVER_MS);
    pressDown();
    pressAt(0);
    expect(notices()).toEqual([]);
  });

  it('is dismissed by the first press with no touch, after a touch on Checking came to nothing', async () => {
    drawList('day-check-out');
    pressDown();
    act(() => void actions()[0]?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    pressAt(0);
    await settled(8_000);
    wait(TAP_OVER_MS);
    pressAt(0);

    expect(notices()).toEqual([]);
  });

  it('is not dismissed by a press held from Checking as the day ended', async () => {
    drawList('day-check-out');
    await settled(7_000);
    pressDown();
    await settled(1_000);
    wait(TAP_OVER_MS);
    act(() => void actions()[0]?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    pressAt(0);

    expect(notices()).toHaveLength(1);
  });

  it('is not dismissed by the rest of a repeated tap, nor is the next one reached', async () => {
    drawList('day-two');
    const later = (now: string) => act(() => keepVisit(laterOn(visitNow(), LONG_LIST.id, now)));
    later('2026-10-26T07:40:00Z');
    await settled(100);
    pressAt(0);
    pressAt(0);
    expect(notices()).toHaveLength(2);

    wait(TAP_OVER_MS);
    pressAt(0);
    pressAt(0);
    expect(shown()).toEqual([
      `5 guests from contacts, sent on 24 Oct 2026 at 09:25.${GUIDE}Dismiss`,
    ]);
  });
});

describe('Add guest after the app was opened again (101, 101a, 101b)', () => {
  it.each([
    [
      'leftReopenedAlone',
      [
        'Add guest · No companions · Sent at 09:32',
        'Añadir invitado · Sin acompañantes · Envío a las 09:32',
        'Ajouter un invité · Sans accompagnant · Envoi à 09:32',
        'Adicionar convidado · Sem acompanhantes · Hora de envio: 09:32',
      ],
    ],
    [
      'leftReopenedOne',
      [
        'Add guest · 1 companion · Sent at 09:32',
        'Añadir invitado · 1 acompañante · Envío a las 09:32',
        'Ajouter un invité · 1 accompagnant · Envoi à 09:32',
        'Adicionar convidado · 1 acompanhante · Hora de envio: 09:32',
      ],
    ],
    [
      'leftReopened',
      [
        NAMELESS,
        'Añadir invitado · 2 acompañantes · Envío a las 09:32',
        'Ajouter un invité · 2 accompagnants · Envoi à 09:32',
        'Adicionar convidado · 2 acompanhantes · Hora de envio: 09:32',
      ],
    ],
  ] as const)('says what was sent and when, with no name: %s', (state, lines) => {
    LANGUAGES.forEach((language, at) => {
      draw(state, language);

      expect(wordsOf(UNSURE)).toContain(lines[at]);
      expect(host.innerHTML).not.toContain('Kelechi');
    });
  });

  it('keeps each dot with the whole of what it introduces', () => {
    draw('leftReopened');
    expect(get(UNSURE).textContent).toContain(
      'Add guest ·\u00a02\u00a0companions ·\u00a0Sent\u00a0at\u00a009:32',
    );
    shell.stacked = true;
    draw('leftReopenedOne');

    expect(get(UNSURE).textContent).toContain(
      'Add guest ·\u00a01 companion ·\u00a0Sent at\u00a009:32',
    );
  });

  it('breaks a word wider than its line at a syllable, and keeps every line its size', () => {
    const lines = () =>
      [...get(UNSURE).querySelectorAll<HTMLElement>('[data-size]')].map((one) => [
        one.textContent,
        Number(one.dataset.size),
      ]);
    const SENT = 'Add guest ·\u00a02\u00a0companions ·\u00a0Sent\u00a0at\u00a009:32';
    Object.assign(shell, { textScale: 2, stacked: true, room: 78 });
    draw('leftReopened');
    expect(lines()).toEqual([
      ['Soirely could not confirm a save.', 15],
      [SENT.replaceAll(/(?<!·)\u00a0(?!0)/gu, ' '), 15],
      ['Check now', 14],
    ]);
    act(() => root.render(null));
    shell.room = 77;
    draw('leftReopened');

    expect(lines()[1]).toEqual(['Add guest ·\u00a02 compan-\nions ·\u00a0Sent at\u00a009:32', 15]);
  });

  it('is asked about as any other, and is on the list by name once it is found', () => {
    draw('leftReopened');
    press(ACT);
    expect(wordsOf(ACT)).toBe('Checking…');
    wait(ANSWER_MS);
    expect(wordsOf(UNSURE)).toMatch(
      /Add guest · 2 companions · Sent at 09:32Checked at 09:41\. Still unconfirmed\.Check again$/u,
    );
    press(ACT);
    wait(ANSWER_MS);

    expect(find(UNSURE)).toBeNull();
    expect(wordsOf(`${ADDED}.title`)).toBe('Added Kelechi Nwosu and 2 companions.');
    expect(called('Kelechi Nwosu')).toHaveLength(1);
  });

  it('offers a fresh form where it was not added, still with no name', () => {
    draw('leftReopenedUnknown');
    press(ACT);
    wait(ANSWER_MS);
    expect(wordsOf(UNSURE)).toBe(
      'The guest was not added.Add guest · 2 companions · Sent at 09:32Nothing was saved.Add guest',
    );
    press(ACT);

    expect(find(UNSURE)).toBeNull();
    expect((get(`${FORM}.name`) as HTMLInputElement).value).toBe('');
  });

  it('can only be dismissed once its day is up', () => {
    draw('leftPast');

    expect(notices()).toEqual([past(NAMELESS)]);
  });
});
