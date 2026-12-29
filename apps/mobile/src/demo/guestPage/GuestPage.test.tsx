// @vitest-environment jsdom
import type { GuestDetails } from '@soirely/api-client';
import { type ComponentProps, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { TitleCap } from '../../components/Text.tsx';
import { heardInOrder, shell } from '../addingGuests/drawnForTests.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { GuestPage } from './GuestPage.tsx';
import type { NoticeCard } from './GuestPageParts.tsx';
import { type Seat, type Stands, linkSent, relinked } from './guestPageRules.ts';
import { CAMILLE, EMEKA, INES, LISTED, TODAY, detailsOf } from './guestPageSample.ts';
import { SpeechProvider } from './GuestPageSpeech.tsx';
import type { Read, Said } from './guestPageStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const caps = vi.hoisted(() => new Map<string | undefined, number | null>());

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({
  WideButton: ({ testID }: { testID: string }) => <button data-testid={testID} />,
}));
vi.mock('../guestList/GuestListFrame.tsx', () => ({ FOOT_FADE: 112 }));
vi.mock('../guestList/GuestListParts.tsx', () => ({
  AllergyChip: () => null,
  Avatar: ({ size, letters }: { size: number; letters?: number }) => (
    <i data-testid="avatar">{[size, letters].join(' ')}</i>
  ),
  ReplyMark: () => null,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { useContext } = await import('react');
  const { TitleCap } = await import('../../components/Text.tsx');
  const { Drawn, MARKS } = await drawn();

  return {
    ...MARKS,
    Words: (props: ComponentProps<typeof Drawn>) => {
      caps.set(props.testID, useContext(TitleCap));

      return <Drawn {...props} />;
    },
  };
});
vi.mock('./GuestPageCards.tsx', () => ({ PageCard: () => null, markOf: () => 'coming' }));
vi.mock('./GuestPageMenu.tsx', () => ({ PaneBar: () => null }));
vi.mock('./GuestPageParts.tsx', async () => ({
  FittedWords: (await drawn()).Drawn,
  NoticeCard: ({ title, line, fix, beside, testID }: ComponentProps<typeof NoticeCard>) => (
    <p data-testid={testID} data-beside={beside}>
      {[title, line].filter((part) => part != null).join(' / ')}
      {fix != null && <button data-testid={fix.testID}>{fix.label}</button>}
    </p>
  ),
  said: (parts: readonly (string | null)[]) => parts.join(', '),
  useRoom: () => (points: number) => points,
}));
vi.mock('./GuestPageRead.tsx', () => ({
  LoadingGuest: () => <p>loading</p>,
  NoGuest: ({ gone }: { gone: boolean }) => <p>{gone ? 'gone' : 'failed'}</p>,
}));

const WEDDING = TOLD.planning.event;
const GALA = TOLD.dayLarge.event;
const NOBODY = { current: null };
const STANDS: Stands = {
  manages: true,
  messages: true,
  seats: true,
  phase: 'live',
  replyBy: null,
  closedOn: null,
};

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const draw = ({
  language = 'en',
  event = WEDDING,
  read = 'read',
  said = null,
  upright = false,
  pane = false,
  alone = false,
  name = EMEKA,
  told = (guest) => guest,
  seat = null,
  stands = STANDS,
  cap = null,
}: {
  language?: Language;
  event?: typeof WEDDING;
  read?: Read;
  said?: Said | null;
  upright?: boolean;
  pane?: boolean;
  alone?: boolean;
  name?: string;
  told?: (guest: GuestDetails) => GuestDetails;
  seat?: Seat | null;
  stands?: Stands;
  cap?: number | null;
} = {}) => {
  const listed = LISTED.find((one) => one.name === name);
  if (listed == null) throw new Error(`${name} is not on the list.`);
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <TitleCap.Provider value={cap}>
          <GuestPage
            event={event}
            open={{
              guest: listed,
              companion: null,
              press: {},
              pane,
              alone,
              outside: false,
              side: 0,
              foot: 0,
              onClose: () => undefined,
            }}
            upright={upright}
            guest={told(detailsOf(listed))}
            seat={seat}
            stands={stands}
            reported={false}
            visit={{ guest: listed.id, read, over: null, said }}
            further={false}
            refs={{ dots: NOBODY, name: NOBODY }}
            onAction={() => undefined}
            onOver={() => undefined}
            onRetry={() => undefined}
            onLeft={() => undefined}
          />
        </TitleCap.Provider>
      </SpeechProvider>,
    ),
  );
};
const line = () => host.querySelector('[data-testid="demo.guestPage.event"]')?.textContent;

describe('the event a guest’s page is about (sc-190518)', () => {
  it.each(LANGUAGES)(
    'is the first line of the page and is heard after the name, %s',
    (language) => {
      for (const upright of [false, true]) {
        draw({ language, upright });

        expect(line()).toBe(eventNamed(WEDDING, language));
        expect(host.textContent?.startsWith(eventNamed(WEDDING, language))).toBe(true);
        expect(heardInOrder(host).slice(0, 2)).toEqual([EMEKA, eventNamed(WEDDING, language)]);
      }
    },
  );

  it('is the event the guest is on the list of', () => {
    draw({ event: GALA });

    expect(line()).toContain('Winter charity gala');
  });

  it('stays the first line over what was just done, which is still heard first', () => {
    draw({ said: 'recorded' });

    expect(host.textContent?.startsWith(line() ?? 'no line')).toBe(true);
    expect(heardInOrder(host).slice(1, 3)).toEqual([EMEKA, line()]);
  });

  it.each(['loading', 'failed', 'gone'] as const)('is named where the guest is %s', (read) => {
    draw({ read });

    expect(line()).toBe(eventNamed(WEDDING, 'en'));
    expect(heardInOrder(host)).toEqual([read, line()]);
  });

  it('keeps the text size the person chose, even over a smaller name', () => {
    draw({ cap: 43 });

    expect(caps.get('demo.guestPage.event')).toBeNull();
    expect(caps.get('demo.guestPage.kept.event')).not.toBeNull();
  });

  it('is left to the sidebar on an iPad on its side, with the list beside it or not', () => {
    for (const alone of [false, true])
      for (const read of ['read', 'loading', 'failed', 'gone'] as const) {
        draw({ pane: true, alone, read });
        expect(line()).toBeUndefined();
      }
  });
});

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

describe('the initials beside a guest’s name (sc-190519)', () => {
  afterEach(() => {
    shell.textScale = 1;
  });

  it.each([
    ['a phone', 1.353, {}, [false, '56 ']],
    ['a phone', 1.786, {}, [true, '44 20']],
    ['a phone', 3.571, {}, [true, '44 20']],
    ['an upright iPad', 3.571, { upright: true }, [false, '64 ']],
    ['the page beside the list', 3.571, { pane: true }, [false, '56 ']],
  ] as const)(
    'stand over it only on %s at the accessibility sizes, text ×%d',
    (_on, scale, how, [over, sizes]) => {
      shell.textScale = scale;
      draw(how);
      const initials = at('avatar');

      expect(initials?.textContent).toBe(sizes);
      expect(initials?.parentElement?.dataset.inRow).toBe(String(!over));
      expect(initials?.nextElementSibling?.contains(at('demo.guestPage.name'))).toBe(true);
    },
  );
});

describe('whose page it is, further down (sc-190519)', () => {
  const scrolled = (y: number) => {
    const page = at('demo.guestPage');
    if (page == null) throw new Error('The page is not drawn.');
    act(() => {
      page.scrollTop = y;
      page.dispatchEvent(new Event('scroll'));
    });
  };

  const KEPT = 'demo.guestPage.kept';
  const seen = () => at(KEPT)?.dataset.unseen === 'false';
  const sized = (page: number, kept: number) => {
    Object.assign(shell.body, { room: page, content: 2000 });
    shell.tall = { [KEPT]: kept };
  };

  beforeEach(() => sized(600, 48));
  afterEach(() => {
    Object.assign(shell.body, { room: 0, content: 0 });
    shell.tall = {};
  });

  it.each([false, true])(
    'stays under the bar with the event, upright iPad or not: %s',
    (upright) => {
      draw({ name: INES, upright });
      expect(seen()).toBe(false);
      scrolled(400);

      expect(seen()).toBe(true);
      expect(at(KEPT)?.textContent).toBe(`${INES}${eventNamed(WEDDING, 'en')}`);
      expect(at('demo.guestPage.kept')?.dataset.unheard).toBe('true');
      scrolled(0);
      expect(seen()).toBe(false);
    },
  );

  it.each([
    ['a phone, over its fade', false, 112],
    ['an upright iPad, which has none', true, 0],
  ])('stays only while 240 points of the page are left to read on %s', (_, upright, fade) => {
    sized(240 + fade + 90, 90);
    draw({ name: INES, upright });
    scrolled(400);
    expect(seen()).toBe(true);

    act(() => root.render(null));
    sized(240 + fade + 90, 91);
    draw({ name: INES, upright });
    scrolled(400);
    expect(seen()).toBe(false);
  });

  it('is left to the pane’s own bar on an iPad on its side', () => {
    draw({ name: INES, pane: true });
    scrolled(400);

    expect(at('demo.guestPage.kept')).toBeNull();
  });
});

describe('a guest’s page on the day (sc-190519)', () => {
  const DAY: Stands = {
    ...STANDS,
    closedOn: '2026-11-04',
    onDay: true,
    startedOn: '2026-11-05',
  };
  const status = () => at('demo.guestPage.status')?.getAttribute('aria-label');
  const alert = () => at('demo.guestPage.seat.missing')?.textContent;
  const plain = () => at('demo.guestPage.seat.said')?.textContent;

  it('alerts to a guest who is coming and has no seat, and says it with their reply', () => {
    draw({ name: INES, stands: DAY });

    expect([alert(), plain(), status()]).toEqual([
      'Not seated yet',
      undefined,
      'Coming, Not seated yet',
    ]);
  });

  it('says where they sit in plain words', () => {
    draw({ name: INES, stands: DAY, seat: { table: 'Table 5', seat: 2, section: null } });

    expect([alert(), plain()]).toEqual([undefined, 'Table 5, seat 2']);
  });

  it('is in plain words too where no reply says they are owed one', () => {
    draw({ stands: DAY });

    expect([alert(), plain()]).toEqual([undefined, 'Not seated yet']);
  });

  it('says nothing of a seat to a guest who is not coming, nor before the day', () => {
    draw({ name: CAMILLE, stands: DAY });
    expect([alert(), plain()]).toEqual([undefined, undefined]);
    draw({ name: INES });
    expect([alert(), plain(), status()]).toEqual([undefined, undefined, 'Coming']);
  });

  it.each([
    ['on a phone', {}],
    ['on an upright iPad', { upright: true }],
    ['on an iPad on its side', { pane: true }],
  ])(
    'has the closed notice record a reply beside its words, with no second button, %s',
    (_, how) => {
      draw({ ...how, stands: DAY });

      expect(at('demo.guestPage.notice.closed.fix')?.textContent).toBe('Record a reply');
      expect(at('demo.guestPage.notice.closed')?.dataset.beside).toBe('true');
      expect(at('demo.guestPage.step')).toBeNull();
    },
  );
});

describe('a link that was replaced, or was not (sc-190519)', () => {
  const said = () => at('demo.guestPage.said')?.textContent;

  it('says after Not now that nobody has it yet, and no longer once it is on its way', () => {
    const replaced = (guest: GuestDetails) => relinked(guest, TODAY);
    draw({ name: INES, said: 'linkReplaced', told: replaced });
    expect(said()).toBe('Link replaced / Soirely has not sent the new link yet.');

    draw({ name: INES, said: 'linkReplaced', told: (guest) => linkSent(replaced(guest)) });
    expect(said()).toBe('Link replaced');
  });

  it('says offline that the old link still works, with nothing of its own to press', () => {
    draw({ name: INES, said: 'notReplacedOffline' });
    const notice = at('demo.guestPage.notDone');

    expect(notice?.textContent).toBe(
      'Link not replaced. The old link still works. Replace it when you are back online.',
    );
    expect(notice?.querySelector('button')).toBeNull();
  });
});
