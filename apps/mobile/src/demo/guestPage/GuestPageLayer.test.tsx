// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { FormLayer } from './GuestPageLayer.tsx';
import { SpeechProvider } from './GuestPageSpeech.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({ column: false, more: null as ((more: boolean) => void) | null }));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (_on: boolean, back: () => void) => {
    shell.systemBack = [
      () => {
        back();

        return true;
      },
    ];
  },
}));
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: seen.column, measure: null }),
}));
vi.mock('../addingGuests/AddingGuestsFormParts.tsx', () => ({
  BarVerb: ({ label, off, testID }: { label: string; off: boolean; testID: string }) => (
    <button data-testid={testID} disabled={off}>
      {label}
    </button>
  ),
}));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({
  WideButton: ({ label, testID }: { label: string; testID: string }) => (
    <button data-testid={testID}>{label}</button>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children, onMore }: { children: ReactNode; onMore: (more: boolean) => void }) => {
    seen.more = onMore;

    return <main>{children}</main>;
  },
}));

const WEDDING = TOLD.planning.event;
const NAMED = eventNamed(WEDDING, 'en');
let host: HTMLElement;
let root: Root;
const cancelled = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  cancelled.mockReset();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Object.assign(shell, { layout: 'phone', systemBack: [] });
  seen.column = false;
  vi.unstubAllGlobals();
});

const draw = (layout: Layout = 'phone', waits = false) => {
  shell.layout = layout;
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <FormLayer
          title="Record a reply"
          event={WEDDING}
          verb={{ label: 'Save', off: waits, onPress: () => undefined, testID: 'save' }}
          waits={waits}
          onCancel={cancelled}
          under={<p>1 coming</p>}
          testID="form"
        >
          <p>Their reply</p>
        </FormLayer>
      </SpeechProvider>,
    ),
  );
};
const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const inPage = () => host.querySelector('main')?.textContent;
const over = () => host.textContent?.replace(inPage() ?? '', '');

describe('the layer Record a reply stands on (sc-190519)', () => {
  it.each(['phone', 'portrait'] as const)('names the event over its title, %s', (layout) => {
    draw(layout);

    expect(over()).toBe(`${NAMED}CancelRecord a replySave1 coming`);
    expect(inPage()).toBe('Their reply');
  });

  it('leaves the event to the sidebar on an iPad on its side', () => {
    draw('landscape');

    expect(over()).toBe('CancelRecord a replySave1 coming');
  });

  it('is left by Cancel, by the system’s back and by neither while a save is on its way', () => {
    draw();
    act(() => at('form.cancel')?.click());
    act(() => void shell.systemBack.at(-1)?.());
    expect(cancelled).toHaveBeenCalledTimes(2);
    draw('phone', true);
    act(() => at('form.cancel')?.click());
    act(() => void shell.systemBack.at(-1)?.());

    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('keeps the line under the bar in place where the title and Save go with the page', () => {
    seen.column = true;
    draw();

    expect(over()).toBe('Cancel1 coming');
    expect(inPage()).toBe(`${NAMED}Record a replyTheir replySave`);
  });

  it('fades at its foot only while there is more', () => {
    draw();
    expect(at('form.fade')).toBeNull();
    act(() => seen.more?.(true));
    expect(at('form.fade')).not.toBeNull();
    act(() => seen.more?.(false));

    expect(at('form.fade')).toBeNull();
  });
});
