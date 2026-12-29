// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { heardInOrder } from '../addingGuests/drawnForTests.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { GuestPage } from './GuestPage.tsx';
import type { Stands } from './guestPageRules.ts';
import { EMEKA, LISTED, detailsOf } from './guestPageSample.ts';
import { SpeechProvider } from './GuestPageSpeech.tsx';
import type { Read, Said } from './guestPageStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({ WideButton: () => null }));
vi.mock('../guestList/GuestListParts.tsx', () => ({
  AllergyChip: () => null,
  Avatar: () => null,
  ReplyMark: () => null,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./GuestPageCards.tsx', () => ({ PageCard: () => null, markOf: () => 'coming' }));
vi.mock('./GuestPageMenu.tsx', () => ({ PaneBar: () => null }));
vi.mock('./GuestPageParts.tsx', async () => ({
  FittedWords: (await drawn()).Drawn,
  NoticeCard: ({ title }: { title: string }) => <p>{title}</p>,
  said: () => '',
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
}: {
  language?: Language;
  event?: typeof WEDDING;
  read?: Read;
  said?: Said | null;
  upright?: boolean;
  pane?: boolean;
  alone?: boolean;
} = {}) => {
  const listed = LISTED.find(({ name }) => name === EMEKA);
  if (listed == null) throw new Error(`${EMEKA} is not on the list.`);
  act(() =>
    root.render(
      <SpeechProvider language={language}>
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
          guest={detailsOf(listed)}
          seat={null}
          stands={STANDS}
          reported={false}
          visit={{ guest: listed.id, read, over: null, said }}
          further={false}
          refs={{ dots: NOBODY, name: NOBODY }}
          onAction={() => undefined}
          onOver={() => undefined}
          onRetry={() => undefined}
          onLeft={() => undefined}
        />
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

  it('is left to the sidebar on an iPad on its side, with the list beside it or not', () => {
    for (const alone of [false, true])
      for (const read of ['read', 'loading', 'failed', 'gone'] as const) {
        draw({ pane: true, alone, read });
        expect(line()).toBeUndefined();
      }
  });
});
