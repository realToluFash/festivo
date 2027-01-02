// @vitest-environment jsdom
import type { GuestDetails } from '@soirely/api-client';
import { type ComponentProps, type Ref, act, useEffect } from 'react';
import { View } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { TitleCap } from '../../components/Text.tsx';
import { heardInOrder, shell, touchIsKept } from '../addingGuests/drawnForTests.tsx';
import { UnderBand, useBandFitted } from '../BandPlace.tsx';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { GuestPage } from './GuestPage.tsx';
import type { PageCard } from './GuestPageCards.tsx';
import type { NoticeCard } from './GuestPageParts.tsx';
import { type Seat, type Stands, linkSent, relinked } from './guestPageRules.ts';
import { CAMILLE, EMEKA, INES, LISTED, TODAY, detailsOf } from './guestPageSample.ts';
import type { NoGuest } from './GuestPageRead.tsx';
import { SpeechProvider } from './GuestPageSpeech.tsx';
import type { Read, Said } from './guestPageStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const aloud = vi.hoisted<(string | null)[]>(() => []);
const caps = vi.hoisted(() => new Map<string | undefined, number | null>());

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../focusSettled.ts', () => ({ useFocusSettled: () => () => undefined }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/ReadOut.tsx', async () => ({
  ...(await drawn()).READ_OUT,
  useReadOut: (words: string | null) => aloud.push(words),
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => shell.reader,
}));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({
  WideButton: ({ testID }: { testID: string }) => <button data-testid={testID} />,
}));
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
vi.mock('./GuestPageCards.tsx', () => ({
  PageCard: ({ section, changed, from, marked }: ComponentProps<typeof PageCard>) =>
    section === 'invitation' ? (
      <i ref={changed as Ref<HTMLElement>} data-testid={section} />
    ) : (
      section === 'companions' &&
      from != null && <i ref={marked as Ref<HTMLElement>} data-testid="companion" />
    ),
  markOf: () => 'coming',
}));
vi.mock('./GuestPageMenu.tsx', () => ({ PaneBar: () => null }));
vi.mock('./GuestPageParts.tsx', async () => ({
  FittedWords: (await drawn()).Drawn,
  NoticeCard: ({ title, aloud, line, fix, beside, testID }: ComponentProps<typeof NoticeCard>) => (
    <p data-testid={testID} data-beside={beside} aria-label={aloud}>
      {[title, line].filter((part) => part != null).join(' / ')}
      {fix != null && <button data-testid={fix.testID}>{fix.label}</button>}
    </p>
  ),
  said: (parts: readonly (string | null)[]) => parts.join(', '),
  useRoom: () => (points: number) => points,
}));
vi.mock('./GuestPageRead.tsx', () => ({
  LoadingGuest: () => <p>loading</p>,
  NoGuest: ({ gone, onWay }: Pick<ComponentProps<typeof NoGuest>, 'gone' | 'onWay'>) => (
    <>
      <p>{gone ? 'gone' : 'failed'}</p>
      <View onLayout={onWay} testID="way" />
    </>
  ),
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

const BAND = 290;

function Band({ since }: { since: string }) {
  const onFitted = useBandFitted();
  useEffect(() => onFitted(BAND), [onFitted]);

  return <b>{`Offline · as of ${since}`}</b>;
}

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
  offlineAsOf = null,
  cap = null,
  foot = null,
  companion = null,
  press = {},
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
  offlineAsOf?: string | null;
  cap?: number | null;
  foot?: number | null;
  companion?: string | null;
  press?: object;
} = {}) => {
  const listed = LISTED.find((one) => one.name === name);
  if (listed == null) throw new Error(`${name} is not on the list.`);
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <UnderBand band={offlineAsOf == null ? null : <Band since={offlineAsOf} />} covered>
          <TitleCap.Provider value={cap}>
            <PhoneFoot tall={foot}>
              <GuestPage
                event={event}
                open={{
                  guest: listed,
                  companion,
                  press,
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
                offline={offlineAsOf != null}
                reported={false}
                visit={{ guest: listed.id, read, over: null, said }}
                further={false}
                refs={{ dots: NOBODY, name: NOBODY }}
                onAction={() => undefined}
                onOver={() => undefined}
                onRetry={() => undefined}
                onLeft={() => undefined}
              />
              <TabFade testID="fade" />
            </PhoneFoot>
          </TitleCap.Provider>
        </UnderBand>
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

describe('the foot of a guest’s page (sc-190505)', () => {
  const FADE_AT = 700;

  beforeEach(() => {
    Object.assign(HTMLElement.prototype, {
      measureInWindow(this: HTMLElement, tell: (...at: number[]) => void) {
        tell(0, this.dataset.testid === 'fade' ? FADE_AT : 0, 375, 112);
      },
    });
  });
  afterEach(() => {
    shell.reader = false;
    Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  });
  const kept = (pageY: number) => touchIsKept(at('demo.guestPage.name') ?? host, pageY);

  it('keeps a touch from its rows from the fade down, on a phone alone', () => {
    draw({ foot: 112 });
    expect([kept(FADE_AT - 1), kept(FADE_AT)]).toEqual([false, true]);
    draw();

    expect(kept(FADE_AT)).toBe(false);
  });

  it('ends over the fade for a screen reader', () => {
    shell.reader = true;
    draw({ foot: 112 });

    expect(at('demo.guestPage')?.dataset.under).toBe('112');
  });
});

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

  it.each([
    [90, true],
    [91, false],
  ])('stays by the same rule where the page ends over the fade: %d points tall', (kept, stays) => {
    shell.reader = true;
    sized(240 + 90, kept);
    draw({ name: INES, foot: 112 });
    scrolled(400);
    shell.reader = false;

    expect(seen()).toBe(stays);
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

describe('a link that could not be replaced, once the page is read again (sc-190519)', () => {
  const ways = [
    ['a phone', {}, 'In ‘Actions for this guest’ (…), choose ‘Replace link…’.'],
    [
      'an upright iPad',
      { upright: true },
      'In ‘Actions for this guest’ (…), choose ‘Replace link…’.',
    ],
    ['an iPad on its side', { pane: true }, 'In the guest’s ‘Actions’, choose ‘Replace link…’.'],
  ] as const;
  const KEPT = 'Link not replaced. The old link still works.';
  const VIEWS: Stands = { ...STANDS, manages: false, messages: false, seats: false };
  const notice = () => at('demo.guestPage.notDone');
  const focused = vi.mocked(moveScreenReaderFocus);

  beforeEach(() => {
    vi.useFakeTimers();
    focused.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(ways)(
    'says where Replace link is, with nothing of its own to press, on %s',
    (_, how, way) => {
      draw({ name: INES, said: 'linkKept', ...how });

      expect(notice()?.textContent).toBe(`${KEPT} ${way}`);
      const spoken = `${KEPT} ${way.replace(' (…)', '')}`;
      expect([notice()?.getAttribute('aria-label'), aloud.at(-1)]).toEqual([spoken, spoken]);
      expect(notice()?.querySelector('button')).toBeNull();
    },
  );

  it.each(['draft', 'live', 'paused'] as const)('says it in every phase, %s', (phase) => {
    draw({ name: INES, said: 'linkKept', stands: { ...STANDS, phase } });

    expect(notice()?.textContent).toContain('choose ‘Replace link…’');
  });

  it.each(ways)('says the status alone to somebody who may only view, on %s', (_, how) => {
    draw({ name: INES, said: 'linkKept', stands: VIEWS, ...how });

    expect(notice()?.textContent).toBe(KEPT);
  });

  describe('where another link is in use', () => {
    const ROOM = 600;
    const CARD = { top: 900, height: 200 };
    const ROW = { top: 700, height: 100 };
    const toSee = ({ top, height }: typeof CARD) => top + height + 16 - ROOM;
    const goes = (change: Parameters<typeof draw>[0]) => {
      shell.wentTo = [];
      draw({ name: INES, ...change });
      act(() => vi.runAllTimers());

      return [...new Set(shell.wentTo)];
    };

    beforeEach(() => {
      Object.assign(HTMLElement.prototype, {
        measureInWindow(this: HTMLElement, tell: (...at: number[]) => void) {
          const { top, height } =
            this === at('companion')
              ? ROW
              : this.firstElementChild === at('invitation')
                ? CARD
                : { top: 0, height: ROOM };
          tell(0, top, 375, height);
        },
      });
      shell.body = { room: ROOM, content: 1500 };
    });

    it('has no notice: Invitation comes into view, and focus goes to the row that says so', () => {
      goes({ said: 'notReplacedOffline', offlineAsOf: '09:36' });
      focused.mockClear();

      expect(goes({ said: 'linkChanged' })).toEqual([toSee(CARD)]);
      expect(notice()).toBeNull();
      expect(focused.mock.calls).toEqual([[at('invitation')]]);
    });

    it.each([
      ['a companion', 'companion'],
      ['the guest', null],
    ])('stays there once the next action is pressed, on a page opened from %s', (_, companion) => {
      const opened = { companion, press: {} };
      expect(goes(opened)).toEqual(companion == null ? [] : [toSee(ROW)]);
      expect(goes({ ...opened, said: 'linkChanged' })).toEqual([toSee(CARD)]);

      expect(goes(opened)).toEqual([]);
      expect(goes({ ...opened, said: 'linkChanged' })).toEqual([toSee(CARD)]);
    });

    it('comes to the companion again for a new press', () => {
      const companion = 'companion';
      goes({ companion, said: 'linkChanged' });

      expect(goes({ companion, press: {} })).toEqual([toSee(ROW)]);
    });

    it('comes to a companion pressed while the link is still said, and stays there', () => {
      const pressed = { companion: 'companion', press: {} };
      goes({ said: 'linkChanged' });

      expect(goes({ ...pressed, said: 'linkChanged' })).toEqual([toSee(ROW)]);
      expect(goes({ ...pressed, press: {}, said: 'linkChanged' })).toEqual([toSee(ROW)]);
      expect(goes({ companion: null, said: 'linkChanged' })).toEqual([toSee(CARD)]);
      expect(goes({ ...pressed, said: 'linkChanged' })).toEqual([toSee(ROW)]);
      expect(goes(pressed)).toEqual([]);
    });
  });

  it.each([
    ['linkKept', STANDS],
    ['linkChanged', VIEWS],
  ] as const)('has focus go to the guest’s name otherwise, %s', (said, stands) => {
    draw({ name: INES, said: 'notReplacedOffline', offlineAsOf: '09:36' });
    act(() => vi.runAllTimers());
    focused.mockClear();
    draw({ name: INES, said, stands });
    act(() => vi.runAllTimers());

    expect(focused.mock.calls).toEqual([[NOBODY.current]]);
  });
});

describe('the offline band over a guest’s page (sc-218616)', () => {
  const ROOM = 591;
  const FADE = 112;
  const REPLY = 'demo.guestPage.status.reply';
  const parts = (first: number) => {
    shell.tall = {
      'demo.bandRoom': ROOM,
      'demo.guestPage.whose': first - 80,
      'demo.guestPage.status': 60,
      [REPLY]: 30,
      'demo.guestPage.bar': 64,
      [KEPT]: 48,
      way: first,
    };
    shell.down = { 'demo.guestPage.whose': 6, 'demo.guestPage.status': first - 38, [REPLY]: 14 };
  };
  const place = () => {
    const bands = [...host.querySelectorAll('b')];

    return bands.length !== 1
      ? bands.length
      : at('demo.guestPage')?.contains(bands[0] ?? null)
        ? 'moves'
        : 'stays';
  };
  const opened = (first: number, change: Parameters<typeof draw>[0] = {}) => {
    act(() => root.render(null));
    parts(first);
    draw({ offlineAsOf: '09:36', ...change });

    return place();
  };

  beforeEach(() => {
    Object.assign(shell.body, { room: ROOM, content: 2000 });
    shell.wentTo = [];
  });
  afterEach(() => {
    Object.assign(shell.body, { room: 0, content: 0 });
    Object.assign(shell, { tall: {}, down: {} });
  });

  it.each([
    ['a phone, over its fade', FADE, {}],
    ['an upright iPad, which has none', 0, { upright: true }],
    [
      'an iPad on its side with the list folded away, under its bar',
      64,
      { pane: true, alone: true },
    ],
    ['a phone where the guest could not be read, for the way back', FADE, { read: 'failed' }],
  ] as const)('stays while the name and the reply are seen whole on %s', (_, taken, change) => {
    expect(opened(ROOM - BAND - taken, change)).toBe('stays');
    expect(opened(ROOM - BAND - taken + 1, change)).toBe('moves');
    expect(host.querySelector('[data-testid="demo.guestPage"] b')?.textContent).toBe(
      'Offline · as of 09:36',
    );
    expect(opened(ROOM - BAND - taken, change)).toBe('stays');
  });

  it('stays over an iPad’s list and the guest beside it', () => {
    expect(opened(ROOM, { pane: true })).toBe('stays');
  });

  it('says the same time while it moves, and after a Try again that failed', () => {
    expect(opened(ROOM)).toBe('moves');
    draw({ offlineAsOf: '09:36' });

    expect(place()).toBe('moves');
    expect(host.querySelector('b')?.textContent).toBe('Offline · as of 09:36');
  });

  it('names the guest under the bar only once their name has gone up after the band', () => {
    opened(ROOM);
    scrolled(BAND);
    expect(seen()).toBe(false);
    scrolled(BAND + 1);
    expect(seen()).toBe(true);
  });

  it('leaves what was read where it was once a Try again gets through', () => {
    opened(ROOM);
    scrolled(BAND + 40);
    draw({ offlineAsOf: null });

    expect(place()).toBe(0);
    expect(shell.wentTo).toEqual([40]);
  });
});
