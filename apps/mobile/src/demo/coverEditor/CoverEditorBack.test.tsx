// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CoverEditorScreen } from './CoverEditorScreen.tsx';
import type { CropOpeners, PartActions } from './CoverPart.tsx';
import {
  type CoverState,
  type Editor,
  type Flow,
  type Framing,
  OPENS_MS,
} from './coverEditorRules.ts';

interface FormProps extends CropOpeners {
  flow: Flow;
  actions: PartActions;
}

interface Crop {
  editor: Editor;
  onFraming: (framing: Framing) => void;
  onDone: () => void;
  onCancel: () => void;
}

const drawn = vi.hoisted(() => ({
  layout: 'phone',
  backs: [] as (() => boolean)[],
  form: null as FormProps | null,
  focused: null as string | null,
  crop: null as Crop | null,
}));

vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: (_name: string, back: () => boolean) => {
      drawn.backs.push(back);

      return {
        remove: () => {
          drawn.backs = drawn.backs.filter((kept) => kept !== back);
        },
      };
    },
  },
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: ({ children, testID }: { children: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return {
    router: {},
    useFocusEffect: (run: () => undefined | (() => void)) => useEffect(run, [run]),
  };
});
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: drawn.layout, tell: () => undefined }),
}));
vi.mock('../../components/Sheet.tsx', async () => {
  const { useEffect, useRef } = await import('react');

  return {
    useFocusBack: (open: boolean, opener: { current: HTMLElement | null }) => {
      const was = useRef(open);
      useEffect(() => {
        if (was.current && !open) drawn.focused = opener.current?.dataset.testid ?? null;
        was.current = open;
      }, [open, opener]);
    },
  };
});
vi.mock('../../components/ReadOut.tsx', () => ({ useSendingWords: () => undefined }));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../events/EventFrame.tsx', () => ({ EventFrame: () => null }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useStacked: () => false,
}));
vi.mock('../overviewStages/StageToast.tsx', () => ({ StageToast: () => null }));
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({ children, overlay }: { children: ReactNode; overlay: ReactNode }) => (
    <>
      {children}
      {overlay}
    </>
  ),
}));
vi.mock('./CoverBehind.tsx', () => ({
  AboutPage: () => null,
  NewEventForm: (props: FormProps) => {
    const { chooseRef, adjustRef } = props;
    drawn.form = props;

    return (
      <>
        <button ref={chooseRef as never} data-testid="choose" />
        <button ref={adjustRef as never} data-testid="adjust" />
      </>
    );
  },
}));
vi.mock('./CoverEditorKit.tsx', () => ({ LOOK: {}, PillButton: () => null }));
vi.mock('./CoverPart.tsx', () => ({ CoverPartBody: () => null }));
vi.mock('./CropEditor.tsx', () => ({
  CropEditor: (props: Crop) => {
    drawn.crop = props;

    return <div data-testid="crop" />;
  },
}));
vi.mock('./EditorBar.tsx', () => ({ EditorBar: () => null }));
vi.mock('./PartScroll.tsx', () => ({ PartScroll: () => null, partSight: () => ({}) }));
vi.mock('./PartWindow.tsx', () => ({ PartWindow: () => null }));

const CLOSER: Framing = { zoom: 2.4, x: 0, y: 0 };

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  drawn.backs = [];
  drawn.focused = null;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: CoverState, layout: string) => {
  drawn.layout = layout;
  act(() =>
    root.render(<CoverEditorScreen {...{ state, atEnd: false, hands: 'wide', fails: {} }} />),
  );
};
/** Android asks the newest listener first, and leaves the screen when none takes the press. */
const back = () => {
  let taken = false;
  act(() => {
    taken = drawn.backs.at(-1)?.() ?? false;
  });

  return taken;
};
const on = (part: 'crop' | 'demo.coverEditor.ask') =>
  host.querySelector(`[data-testid="${part}"]`) != null;
const form = () => {
  if (drawn.form == null) throw new Error('New event was not drawn.');

  return drawn.form;
};
const crop = () => {
  if (drawn.crop == null) throw new Error('Crop photo was not drawn.');

  return drawn.crop;
};
const adjust = () => act(() => form().actions.onAdjust());

describe.each(['phone', 'landscape', 'portrait'])(
  'Android’s Back in New event’s crop, %s (sc-190510)',
  (layout) => {
    it('is the form’s own again before the crop opens and after it closes', () => {
      draw('newDone', layout);
      expect(drawn.backs).toHaveLength(0);
      adjust();
      expect(on('crop')).toBe(true);
      expect(back()).toBe(true);
      expect(on('crop')).toBe(false);
      expect(drawn.backs).toHaveLength(0);
      expect(drawn.focused).toBe('adjust');
    });

    it('goes back to the button a photo was chosen from', () => {
      draw('newNone', layout);
      act(() => form().actions.onUpload());
      act(() => void vi.advanceTimersByTime(OPENS_MS));
      expect(drawn.focused).toBeNull();
      expect(back()).toBe(true);
      expect([on('crop'), drawn.focused]).toEqual([false, 'choose']);
    });

    it('asks before a moved crop is lost, and keeps editing on a second press', () => {
      draw('newDone', layout);
      const before = form().flow.pending;
      adjust();
      act(() => crop().onFraming(CLOSER));
      expect(back()).toBe(true);
      expect([on('crop'), on('demo.coverEditor.ask')]).toEqual([true, true]);
      expect(back()).toBe(true);
      expect([on('crop'), on('demo.coverEditor.ask')]).toEqual([true, false]);
      expect(crop().editor.framing).toEqual(CLOSER);
      expect(form().flow.pending).toEqual(before);
    });

    it('stops an upload and keeps the framing', () => {
      draw('newNone', layout);
      act(() => form().actions.onUpload());
      act(() => void vi.advanceTimersByTime(OPENS_MS));
      act(() => crop().onFraming(CLOSER));
      act(() => crop().onDone());
      expect(crop().editor.sending).not.toBeNull();
      expect(back()).toBe(true);
      expect(on('crop')).toBe(true);
      expect(crop().editor).toMatchObject({ sending: null, framing: CLOSER, asking: false });
    });
  },
);
