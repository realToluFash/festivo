// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import { type SampleEvent, sampleEvent } from '../events/EventsSample.ts';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { LANGUAGES, type Language } from '../writeToGuests/writeWords.ts';
import { CoverSpeech } from './CoverSpeech.tsx';
import { CropEditor } from './CropEditor.tsx';
import type { EditorBar } from './EditorBar.tsx';
import { type CoverState, type Device, STATES, WAYS } from './coverEditorRules.ts';
import { coverWordsIn } from './coverEditorWords.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const heard = vi.hoisted(() => ({
  bar: null as Partial<Parameters<typeof EditorBar>[0]> | null,
  aloud: [] as (string | null)[],
  covered: [] as boolean[],
  arrival: { current: null },
}));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => heard.aloud.push(words),
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: (covered: boolean) => {
    heard.covered.push(covered);

    return heard.arrival;
  },
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./CoverArt.tsx', () => ({ PhotoArt: () => null }));
vi.mock('./CoverEditorKit.tsx', () => ({
  LOOK: {},
  FootFade: () => null,
  KitMark: () => null,
  StageLine: ({ words }: { words: string }) => <p data-testid="warning">{words}</p>,
  useBarFlash: () => ({ measured: () => undefined }),
}));
vi.mock('./EditorBar.tsx', () => ({
  EditorBar: (props: Parameters<typeof EditorBar>[0]) => {
    heard.bar = props;

    return <h1>{props.title}</h1>;
  },
}));

const WEDDING = sampleEvent('evt-wed-4') as SampleEvent;
const LARGEST = 3.571;
const FIRST = 1.786;
const EVENT = 'demo.coverEditor.editor.event';
const ABOVE = [
  'warning',
  'demo.coverEditor.editor.zoomOut',
  ...WAYS.map((way) => `demo.coverEditor.editor.${way}`),
  'demo.coverEditor.editor.reset',
];

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(HTMLElement.prototype, { scrollTo: () => undefined });
  Object.assign(heard, { bar: null, aloud: [], covered: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  shell.textScale = 1;
  vi.unstubAllGlobals();
});

function draw({
  state = 'far',
  device = 'phone',
  event = WEDDING,
  language = 'en',
  scale = LARGEST,
}: {
  state?: CoverState;
  device?: Device;
  event?: SampleEvent | null;
  language?: Language;
  scale?: number;
} = {}) {
  shell.textScale = scale;
  const { editor } = STATES[state].flow;
  if (editor == null) throw new Error(`Crop photo is not open as ${state}.`);
  act(() =>
    root.render(
      <CoverSpeech language={language}>
        <CropEditor
          device={device}
          editor={editor}
          event={event}
          thirds={false}
          onFraming={() => undefined}
          onDone={() => undefined}
          onCancel={() => undefined}
        />
      </CoverSpeech>,
    ),
  );
}

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

describe('the event Crop photo is for, at the accessibility sizes on a phone (sc-190510)', () => {
  it.each(
    LANGUAGES.flatMap((language) => [FIRST, LARGEST].map((scale) => [language, scale] as const)),
  )('is last in the column and heard with the title, once, %s, text ×%d', (language, scale) => {
    draw({ language, scale });
    const line = at(EVENT);
    const said = eventNamed(WEDDING, language);

    expect(line?.textContent).toBe(said);
    for (const before of ABOVE)
      expect(
        (at(before)?.compareDocumentPosition(line as HTMLElement) ?? 0) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    expect(
      at('demo.coverEditor.editor.under')?.textContent?.endsWith(
        `${coverWordsIn(language).help}${said}`,
      ),
    ).toBe(true);
    expect(line?.closest('[data-unheard="true"]')).not.toBeNull();
    expect(heard.bar?.about).toBe(said);
    expect(heard.bar?.titleRef).toBe(heard.arrival);
  });

  it('is not said again as the warning comes in', () => {
    draw({ state: 'open' });
    expect(heard.aloud.at(-1)).toBeNull();

    draw({ state: 'far' });
    expect(heard.aloud.at(-1)).toBe('May look blurry at this zoom.');
    expect(new Set(heard.covered)).toEqual(new Set([false]));
  });

  it.each<[string, Parameters<typeof draw>[0]]>([
    ['below those sizes', { scale: 1.353 }],
    ['on an iPad upright', { device: 'upright' }],
    ['on an iPad on its side', { device: 'side' }],
    ['of a new event with no name yet', { event: null }],
  ])('is not there %s', (_where, how) => {
    draw(how);

    expect(at(EVENT)).toBeNull();
    expect(heard.bar?.about).toBeUndefined();
  });
});
