// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { AddingGuestsScreen } from '../addingGuests/AddingGuestsScreen.tsx';
import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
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
    said: [] as string[],
    toEvents: 0,
  };

  return Object.assign(now, {
    draws: (props: ListProps) => {
      now.list = props;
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
vi.mock('../../offline.ts', () => ({ usePullToRefresh: () => ({}) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/GuestInvitation.tsx', () => ({ MarkInvited: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect, useRef } = await import('react');

  return {
    ...(await drawn()).READ_OUT,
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
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/MakeLiveAsk.tsx', () => ({
  useMakeLive: () => ({ s: null }),
  MakeLiveAsk: () => null,
}));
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
    GuestListFrame: ({ covered, children }: Pick<FrameProps, 'covered' | 'children'>) => {
      useSystemBack(!covered, () => {
        page.toEvents += 1;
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
      {props.notices?.((landing, then) => {
        page.landings.push(landing);
        then();

        return () => undefined;
      })}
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
  Object.assign(shell, { layout: 'phone', stacked: false, room: 0 });
  Object.assign(page, { list: null, landings: [], said: [], toEvents: 0 });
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
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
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
      'Soirely could not confirm a save. Kelechi Nwosu and 2 companions ·\u00a0Sent\u00a0at\u00a009:41',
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

  it('keeps the time whole on its line, and lets it break at the accessibility sizes', () => {
    draw('leftLongest');
    expect(get(UNSURE).textContent).toContain(
      'Chief Mrs Folasade Okonkwo-Williams and 2 companions ·\u00a0Sent\u00a0at\u00a009:32',
    );
    shell.stacked = true;
    draw('left');

    expect(get(UNSURE).textContent).not.toContain('\u00a0');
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
