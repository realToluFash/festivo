// @vitest-environment jsdom
import { type ReactNode, type Ref, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MomentBox, type Picking, PickerLayer, pick, rememberOpener } from './MomentPick.tsx';

const phone = vi.hoisted(() => ({
  os: 'ios',
  module: true,
  value: '',
  turn: (_picked: Date) => {},
  choose: () => {},
  scrub: () => {},
  touch: () => {},
  focus: [] as unknown[],
  android: null as null | {
    value: Date;
    onChange: (event: { type: string }, picked?: Date) => void;
  },
}));

interface ViewProps {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  onPress?: () => void;
  onAccessibilityTap?: () => void;
  onAccessibilityEscape?: () => void;
  accessibilityLabel?: string;
  accessibilityViewIsModal?: boolean;
  testID?: string;
}

vi.mock('react-native', () => {
  const Drawn = ({ children, ref, onPress, ...props }: ViewProps) => {
    if (props.onAccessibilityEscape != null) phone.scrub = props.onAccessibilityEscape;
    if (props.onAccessibilityTap != null) phone.touch = props.onAccessibilityTap;

    return (
      <div
        ref={ref}
        aria-label={props.accessibilityLabel}
        data-modal={props.accessibilityViewIsModal}
        data-testid={props.onAccessibilityTap == null ? props.testID : 'dimmed'}
        onClick={onPress}
      >
        {children}
      </div>
    );
  };

  return {
    Platform: {
      get OS() {
        return phone.os;
      },
    },
    Pressable: Drawn,
    ScrollView: ({ children }: ViewProps) => <div>{children}</div>,
    View: Drawn,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  };
});
vi.mock('@react-native-community/datetimepicker', () => ({
  default: ({
    value,
    onChange,
  }: {
    value: Date;
    onChange: (event: unknown, picked: Date) => void;
  }) => {
    phone.value = value.toISOString().slice(0, 16);
    phone.turn = (picked) => onChange({}, picked);

    return null;
  },
  DateTimePickerAndroid: {
    open: (opened: NonNullable<typeof phone.android>) => {
      phone.android = opened;
    },
  },
}));
vi.mock('../../modules/day-choice/index.ts', () => ({
  get DayChoiceView() {
    if (!phone.module) return null;

    return ({ onChooseDay, children }: { onChooseDay: () => void; children: ReactNode }) => {
      phone.choose = onChooseDay;

      return children;
    };
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../layout/useWindowDimensions.ts', () => ({
  useWindowDimensions: () => ({ width: 375, height: 667, fontScale: 1 }),
}));
vi.mock('./datePicker/CalendarScroll.tsx', () => ({
  Covers: () => null,
  Edges: () => null,
  useScrolled: () => ({ moveTo: () => undefined }),
}));
vi.mock('./Measured.tsx', () => ({ Measured: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('./settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('./Field.tsx', () => ({ fieldStyles: {} }));
vi.mock('./Screen.tsx', () => ({
  bothRefs: (held: { current: unknown }) => (view: unknown) => {
    held.current = view;
  },
}));
vi.mock('./screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: unknown) => phone.focus.push(view),
  useScreenReaderOn: () => false,
}));
vi.mock('./SettingsParts.tsx', () => ({
  Pill: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));
vi.mock('./TapPressable.tsx', () => ({
  TapPressable: ({ onPress, testID }: ViewProps) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));
vi.mock('./Text.tsx', async () => ({
  Text: ({ children }: { children: ReactNode }) => children,
  TitleCap: (await import('react')).createContext(null),
}));
vi.mock('./Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const TODAY = { date: '2026-10-24', time: '23:59' };
const EMPTY = { date: '', time: '23:59' };
const FILLED = { date: '2026-11-04', time: '23:59' };

const take = vi.fn();
const closed = vi.fn();
let host: HTMLElement;
let root: Root;

const open = (picking: Partial<Picking> = {}) =>
  act(() =>
    root.render(
      <PickerLayer
        key={JSON.stringify(picking)}
        picking={{
          title: 'Reply by',
          mode: 'date',
          field: EMPTY,
          opensOn: TODAY,
          take,
          ...picking,
        }}
        locale="en-GB"
        onClose={closed}
      />,
    ),
  );
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const turnTo = (day: string) => act(() => phone.turn(new Date(`${day}T23:59:00Z`)));
const tapDay = (day?: string) => {
  if (day != null) turnTo(day);
  act(() => phone.choose());
};
const WAYS: [string, () => void][] = [
  ['a tap on the dimmed area', () => at('dimmed')?.click()],
  ['VoiceOver’s activation of it', () => phone.touch()],
  ['the two-finger scrub', () => phone.scrub()],
];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  take.mockReset();
  closed.mockReset();
  Object.assign(phone, { os: 'ios', module: true, focus: [], android: null });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(WAYS)('%s (sc-221458)', (_way, dismiss) => {
  it('leaves an empty date empty, also after a turn to another month', () => {
    open();
    expect(phone.value).toBe('2026-10-24T23:59');
    turnTo('2026-12-24');
    act(dismiss);

    expect(take).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('takes a day that was tapped', () => {
    open();
    tapDay('2026-10-30');
    act(dismiss);

    expect(take.mock.calls).toEqual([[{ date: '2026-10-30', time: '23:59' }]]);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('takes the highlighted day once it was tapped', () => {
    open();
    tapDay();
    act(dismiss);

    expect(take.mock.calls).toEqual([[TODAY]]);
  });

  it('never changes a filled date with no day tapped', () => {
    open({ field: FILLED });
    act(dismiss);
    expect(take.mock.calls).toEqual([[FILLED]]);

    take.mockReset();
    open({ field: FILLED, title: 'Again' });
    turnTo('2026-12-04');
    act(dismiss);
    expect(take).not.toHaveBeenCalled();
  });

  it('keeps the time the clock shows', () => {
    open({ mode: 'time', field: FILLED });
    act(() => phone.turn(new Date('2026-11-04T18:30:00Z')));
    act(dismiss);

    expect(take.mock.calls).toEqual([[{ date: '2026-11-04', time: '18:30' }]]);
  });
});

describe('Done', () => {
  it('takes the day shown, the first one included', () => {
    open();
    act(() => at('events.pick.done')?.click());

    expect(take.mock.calls).toEqual([[TODAY]]);
  });

  it('takes the day another month shows', () => {
    open();
    turnTo('2026-12-24');
    act(() => at('events.pick.done')?.click());

    expect(take.mock.calls).toEqual([[{ date: '2026-12-24', time: '23:59' }]]);
  });
});

describe('the dimmed area’s words', () => {
  const says = () => at('dimmed')?.ariaLabel ?? at('dimmed')?.getAttribute('aria-label');

  it('are Close while the date would stay empty, and Done once a day is chosen', () => {
    open();
    expect(says()).toBe('toast.close');
    turnTo('2026-12-24');
    expect(says()).toBe('toast.close');
    tapDay();
    expect(says()).toBe('eventForm.pickerDone');
  });

  it('are inside the modal with the card, where VoiceOver reaches them (sc-22146)', () => {
    open();
    const modals = host.querySelectorAll('[data-modal="true"]');

    expect(modals).toHaveLength(1);
    expect(modals[0]?.contains(at('dimmed'))).toBe(true);
    expect(modals[0]?.contains(at('events.pick.done'))).toBe(true);
  });

  it('are Done on a filled date and on a clock', () => {
    open({ field: FILLED });
    expect(says()).toBe('eventForm.pickerDone');
    open({ mode: 'time' });
    expect(says()).toBe('eventForm.pickerDone');
  });
});

describe('a build without the calendar’s module', () => {
  it('takes any change of day as the choice', () => {
    phone.module = false;
    open();
    turnTo('2026-10-30');
    act(() => at('dimmed')?.click());

    expect(take.mock.calls).toEqual([[{ date: '2026-10-30', time: '23:59' }]]);
  });
});

describe('the screen reader’s focus (sc-22146)', () => {
  it('goes back to the box that opened the card', () => {
    act(() =>
      root.render(
        <MomentBox
          label="Starts"
          mode="date"
          value="2026-11-04"
          locale="en-GB"
          onPress={() => {}}
          testID="box"
        />,
      ),
    );
    act(() => at('box')?.click());
    const box = at('box');
    const card = createRoot(document.createElement('div'));
    act(() =>
      card.render(
        <PickerLayer
          picking={{ title: '', mode: 'date', field: FILLED, take }}
          locale="en-GB"
          onClose={closed}
        />,
      ),
    );
    act(() => card.unmount());
    act(() => vi.advanceTimersByTime(300));

    expect(box).not.toBeNull();
    expect(phone.focus).toEqual([box]);
  });

  it('goes to the view the opener holds once the card has gone', () => {
    const ref = { current: { name: 'empty' } as never };
    rememberOpener(ref);
    open();
    act(() => root.render(null));
    const filled = { name: 'filled' };
    ref.current = filled as never;
    act(() => vi.advanceTimersByTime(300));

    expect(phone.focus).toEqual([filled]);
  });
});

describe('Android’s dialog', () => {
  it('opens an empty date where it is told, and takes only what was set', () => {
    phone.os = 'android';
    const hold = vi.fn();
    pick({ title: '', mode: 'date', field: EMPTY, opensOn: TODAY, take }, hold);
    phone.android?.onChange({ type: 'dismissed' });
    expect(take).not.toHaveBeenCalled();
    phone.android?.onChange({ type: 'set' }, phone.android.value);

    expect(take.mock.calls).toEqual([[TODAY]]);
    expect(hold).not.toHaveBeenCalled();
  });
});
