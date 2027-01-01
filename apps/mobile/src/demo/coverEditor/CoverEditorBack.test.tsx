// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { CoverEditorScreen } from './CoverEditorScreen.tsx';
import { type CropOpeners, NewEventCover, type PartActions } from './CoverPart.tsx';
import {
  type CoverState,
  type Editor,
  type Flow,
  type Framing,
  OPENS_MS,
  UPLOAD_MS,
} from './coverEditorRules.ts';

interface FormProps extends CropOpeners {
  flow: Flow;
  actions: PartActions;
}

interface Pressed {
  ref?: unknown;
  onPress: () => void;
  testID: string;
}

interface PartProps {
  children: (body: null) => ReactNode;
  over: { layer: ReactNode } | null;
  bar: ReactNode;
  heading: { current: HTMLElement | null };
  topAt: { current: number };
}

interface Laid {
  children?: ReactNode;
  testID?: string;
  nativeID?: string;
  onLayout?: (event: { nativeEvent: { layout: { height: number } } }) => void;
}

interface Bar {
  titleRef: unknown;
  named?: (centred: boolean) => ReactNode;
  verb: { label: string; says?: string };
  onTitleGoes?: (size: number | null) => void;
}

interface Scroll {
  children: ReactNode;
  onNameGoes?: (gone: boolean) => void;
}

interface Said {
  actions?: Pressed[];
  readRef?: unknown;
  quiet?: boolean;
  testID: string;
}

interface Crop {
  editor: Editor;
  event: { name: string } | null;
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
  stacked: false,
  helpers: {} as Record<string, boolean>,
  heading: null as { current: HTMLElement | null } | null,
  quiet: false,
  topAt: null as { current: number } | null,
  titleGoes: undefined as ((size: number | null) => void) | undefined,
  named: undefined as Bar['named'],
  verb: null as Bar['verb'] | null,
  nameGoes: undefined as ((gone: boolean) => void) | undefined,
  laid: {} as Record<string, Laid['onLayout']>,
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
  View: ({ children, testID, nativeID, onLayout }: Laid) => {
    if (nativeID != null) drawn.laid[nativeID] = onLayout;

    return <div data-testid={testID}>{children}</div>;
  },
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
vi.mock('./CoverColour.tsx', () => ({
  CoverChoices: ({ onPick }: { onPick: (choice: string) => void }) => (
    <>
      {['default', 'photo', 'colour'].map((choice) => (
        <button key={choice} data-testid={`choice.${choice}`} onClick={() => onPick(choice)} />
      ))}
    </>
  ),
  SwatchPicker: ({ on, onPick }: { on: string | null; onPick: (swatch: string) => void }) => (
    <button data-testid="swatch" data-on={on} onClick={() => onPick('cobalt')} />
  ),
  NoColourYet: () => null,
  InfoLine: ({ children, testID }: { children: string; testID: string }) => (
    <p data-testid={testID}>{children}</p>
  ),
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/screenReaderNow.ts', () => ({ screenReaderNow: () => null }));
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
  useStacked: () => drawn.stacked,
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
vi.mock('./CoverArt.tsx', () => ({ CoverFrame: () => null }));
vi.mock('./CoverEditorKit.tsx', () => {
  const PillButton = ({ ref, onPress, testID }: Pressed) => (
    <button ref={ref as never} onClick={onPress} data-testid={testID} />
  );

  return {
    LOOK: {},
    PillButton,
    Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    DescribeField: () => null,
    Hair: () => null,
    Helper: ({ whole = false, children }: { whole?: boolean; children: string }) => {
      drawn.helpers[children] = whole;

      return null;
    },
    Notice: ({ actions = [], readRef, quiet = false, testID }: Said) => {
      if (testID === 'demo.coverEditor.part.loses') drawn.quiet = quiet;

      return (
        <>
          <p ref={readRef as never} data-testid={testID} />
          {actions.map((action) => (
            <PillButton key={action.testID} {...action} />
          ))}
        </>
      );
    },
    SwitchRow: () => null,
    UnsavedMark: () => null,
  };
});
vi.mock('./CropEditor.tsx', () => ({
  CropEditor: (props: Crop) => {
    drawn.crop = props;

    return <div data-testid="crop" />;
  },
}));
vi.mock('./EditorBar.tsx', () => ({
  EditorBar: ({ titleRef, named, verb, onTitleGoes }: Bar) => {
    drawn.titleGoes = onTitleGoes;
    drawn.named = named;
    drawn.verb = verb;

    return <h1 ref={titleRef as never} data-testid="title" />;
  },
  BarTitle: () => null,
}));
vi.mock('./PartScroll.tsx', () => ({
  PartScroll: ({ children, onNameGoes }: Scroll) => {
    drawn.nameGoes = onNameGoes;

    return <div>{children}</div>;
  },
  partSight: () => ({}),
}));
vi.mock('./PartWindow.tsx', () => ({
  PartWindow: ({ children, over, bar, heading, topAt }: PartProps) => {
    drawn.heading = heading;
    drawn.topAt = topAt;

    return (
      <>
        {bar}
        {children(null)}
        {over?.layer}
      </>
    );
  },
}));

const CLOSER: Framing = { zoom: 2.4, x: 0, y: 0 };

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  drawn.backs = [];
  drawn.focused = null;
  drawn.stacked = false;
  drawn.helpers = {};
  drawn.form = null;
  drawn.named = undefined;
  drawn.verb = null;
  drawn.nameGoes = undefined;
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
    root.render(
      <CoverEditorScreen {...{ state, atEnd: false, hands: 'wide', fails: {}, language: 'en' }} />,
    ),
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
const on = (part: 'crop' | 'title' | 'demo.coverEditor.ask') =>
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

describe.each(['phone', 'landscape', 'portrait'])(
  'focus after a saved event’s crop, %s (sc-190510)',
  (layout) => {
    const press = (part: 'replace' | 'change') => {
      const button = host.querySelector<HTMLElement>(
        `[data-testid="demo.coverEditor.part.${part}"]`,
      );
      if (button == null) throw new Error(`No ${part} button was drawn.`);
      act(() => button.click());
      act(() => void vi.advanceTimersByTime(OPENS_MS));
      expect(on('crop')).toBe(true);
    };
    const cancel = () => act(() => crop().onCancel());

    it('goes back to the button pressed, Replace or Change photo', () => {
      draw('stale', layout);
      press('replace');
      cancel();
      expect([on('crop'), drawn.focused]).toEqual([false, 'demo.coverEditor.part.replace']);
      press('change');
      cancel();
      expect([on('crop'), drawn.focused]).toEqual([false, 'demo.coverEditor.part.change']);
    });

    it('goes to Change photo once Done has taken the notice and its Replace away', () => {
      draw('stale', layout);
      press('replace');
      act(() => crop().onDone());
      act(() => void vi.advanceTimersByTime(UPLOAD_MS));
      expect(host.querySelector('[data-testid="demo.coverEditor.part.replace"]')).toBeNull();
      expect([on('crop'), drawn.focused]).toEqual([false, 'demo.coverEditor.part.change']);
    });
  },
);

describe('where a screen reader starts on Cover photo (sc-190510)', () => {
  const starts = () => drawn.heading?.current?.dataset.testid;

  it.each<CoverState>(['cardRemoved', 'replaced'])(
    'is the warning, read once, on a phone at the accessibility sizes: %s',
    (state) => {
      drawn.stacked = true;
      draw(state, 'phone');
      expect([starts(), drawn.quiet]).toEqual(['demo.coverEditor.part.loses', true]);
    },
  );

  it('is the title everywhere else', () => {
    draw('cardRemoved', 'phone');
    expect([starts(), drawn.quiet]).toEqual(['title', false]);
    act(() => root.unmount());
    root = createRoot(host);
    drawn.stacked = true;
    draw('cardRemoved', 'portrait');
    expect([starts(), drawn.quiet]).toEqual(['title', false]);
  });

  it('is the title where a failed save’s line stands above the warning', () => {
    drawn.stacked = true;
    draw('cardRemovedNotSaved', 'phone');
    expect(starts()).toBe('title');
  });
});

describe('the event’s name on Cover photo (sc-190510)', () => {
  it.each(['phone', 'portrait'])('is given to the bar, %s', (layout) => {
    draw('cardRemoved', layout);
    expect(drawn.named?.(false)).toMatchObject({
      props: { testID: 'demo.coverEditor.part.event' },
    });
  });

  it('is left to the sidebar on an iPad on its side', () => {
    draw('cardRemoved', 'landscape');
    expect(on('title')).toBe(true);
    expect(drawn.named).toBeUndefined();
  });
});

describe('what Save on Cover photo says (sc-190510)', () => {
  it('is the event’s name too, only while the title is in the page and the name has gone', () => {
    const titleGoes = (size: number | null) => act(() => drawn.titleGoes?.(size));
    const nameGoes = (gone: boolean) => act(() => drawn.nameGoes?.(gone));
    draw('cardRemoved', 'phone');
    expect(drawn.verb?.label).toBe('Save');
    expect(drawn.verb?.says).toBeUndefined();
    nameGoes(true);
    expect(drawn.verb?.says).toBeUndefined();
    titleGoes(28);
    expect(drawn.verb?.says).toBe('Save. Adaeze & Tunde’s wedding');
    nameGoes(false);
    expect(drawn.verb?.says).toBeUndefined();
    nameGoes(true);
    titleGoes(null);
    expect(drawn.verb?.says).toBeUndefined();
  });
});

describe('the event Crop photo is for (sc-190510)', () => {
  it('is the one Cover photo is about, and none while a new event has no name', () => {
    draw('far', 'phone');
    expect(crop().event?.name).toBe('Adaeze & Tunde’s wedding');
    draw('newDone', 'phone');
    adjust();
    expect(crop().event).toBeNull();
  });
});

describe('where a failed save takes the page (sc-190510)', () => {
  it('is the title, under the event’s name, while the title is in the page', () => {
    draw('cardNotSaved', 'phone');
    expect(drawn.topAt?.current).toBe(0);
    act(() => drawn.titleGoes?.(28));
    act(() =>
      drawn.laid['demo.coverEditor.page.named']?.({ nativeEvent: { layout: { height: 60 } } }),
    );
    expect(drawn.topAt?.current).toBe(60 + tokens.spaceXxs);
    act(() => drawn.titleGoes?.(null));
    expect(drawn.topAt?.current).toBe(0);
  });
});

describe('the lines under Cover photo’s buttons (sc-190510)', () => {
  it.each(['card', 'none', 'newNone', 'newDone'] as const)('keep every word whole, %s', (state) => {
    draw(state, 'phone');
    if (drawn.form != null) act(() => root.render(<NewEventCover {...form()} />));

    expect(Object.keys(drawn.helpers)).toContain('Large landscape photos work best.');
    expect(Object.values(drawn.helpers).every((whole) => whole)).toBe(true);
  });
});
