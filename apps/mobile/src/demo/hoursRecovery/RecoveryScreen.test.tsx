// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { RecoveryScreen } from './RecoveryScreen.tsx';
import type { RecoveryState } from './recoveryRules.ts';

interface Button {
  label: string;
  onPress: () => void;
  testID: string;
}

const held = vi.hoisted(() => ({ testID: null as string | null }));
const mounted = vi.hoisted(() => ({ count: 0 }));

vi.mock('react-native', () => ({
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('i18next', () => ({ getFixedT: () => (key: string) => key }));
vi.mock('../../components/Buttons.tsx', () => {
  const Plain = ({ label, onPress, testID }: Button) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  );

  return { QuietButton: Plain, SecondaryButton: Plain };
});
vi.mock('../../components/MomentPick.tsx', () => ({ PickerLayer: () => null, pick: vi.fn() }));
vi.mock('../../components/ReadOut.tsx', () => ({ readOut: vi.fn() }));
vi.mock('../../components/Summary.tsx', () => ({ PageToast: () => null }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../components/Title.tsx', () => ({
  Title: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  screenReaderHolds: (view: HTMLElement | null) =>
    Promise.resolve(view != null && view.dataset.testid === held.testID),
  useScreenReaderOn: () => false,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../../steps/Lines.tsx', () => ({
  DemoOnly: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../DemoScreen.tsx', () => ({ goBack: vi.fn() }));
vi.mock('../shiftClock/StaffHoursScreen.tsx', () => ({
  SummaryCard: () => null,
  HoursRowView: ({ one, onCorrect }: { one: { id: string }; onCorrect: (ref: null) => void }) => (
    <button data-testid={`correct.${one.id}`} onClick={() => onCorrect(null)} />
  ),
}));
vi.mock('./RecoverySheet.tsx', () => ({
  RecoverySheet: ({
    open,
    cancel,
    onCancel,
    ask,
    children,
  }: {
    open: boolean;
    cancel: { testID: string } | null;
    onCancel: () => void;
    ask: { title: string; confirm: { testID: string }; onConfirm: () => void } | null;
    children: ReactNode;
  }) => {
    const [instance] = useState(() => (mounted.count += 1));

    return (
      <section data-open={open} data-instance={instance}>
        {cancel != null && <button data-testid={cancel.testID} onClick={onCancel} />}
        {ask != null && (
          <dialog>
            <button data-testid={ask.confirm.testID} onClick={ask.onConfirm} />
          </dialog>
        )}
        {children}
      </section>
    );
  },
}));
vi.mock('./RecoveryParts.tsx', () => ({
  hintsOf: () => ({ in: '', out: '' }),
  shiftWords: () => '',
  TimesCard: () => null,
  TimesFields: ({ shownBy }: { shownBy?: number }) => <output data-shown-by={shownBy} />,
  RecoveryStatus: ({
    recovery,
    answered,
    takesFocus,
    firstRef,
    onCheck,
    onLatest,
  }: {
    recovery: { original: string };
    answered: number;
    takesFocus: boolean;
    firstRef: Ref<HTMLButtonElement>;
    onCheck: () => void;
    onLatest: () => void;
  }) => (
    <div data-testid="status" data-answer={answered} data-takes-focus={takesFocus}>
      <button
        ref={firstRef}
        data-testid="recovery.action"
        onClick={recovery.original === 'unknown' ? onCheck : onLatest}
      />
    </div>
  ),
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  held.testID = null;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: RecoveryState) =>
  act(() => root.render(<RecoveryScreen state={state} language="en" />));
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (testID: string) =>
  act(async () => {
    find(testID)!.click();
    await vi.runAllTimersAsync();
  });
const sheet = () => host.querySelector<HTMLElement>('section')!.dataset;
const status = () => find('status')?.dataset;

it.each(['leave', 'leaveUnavailable'] as const)(
  'asks about the sheet %s opened with, and not about the next one',
  async (state) => {
    draw(state);
    expect(host.querySelector('dialog')).not.toBeNull();

    await press('recovery.leave');
    expect(sheet().open).toBe('false');
    expect(host.querySelector('dialog')).toBeNull();

    await press('correct.tope');
    expect(sheet().open).toBe('true');
    expect(host.querySelector('dialog')).toBeNull();
    expect(status()).toBeUndefined();
  },
);

it('closes the sheet that was open, with its content, and opens a new one', async () => {
  draw('hours');
  await press('correct.tope');
  const { instance } = sheet();

  await press('recovery.cancel');
  expect(sheet()).toMatchObject({ open: 'false', instance });
  expect(host.querySelector('output')).not.toBeNull();

  await press('correct.tope');
  expect(sheet().open).toBe('true');
  expect(sheet().instance).not.toBe(instance);
});

it('leaves a result its focus as focus moves on to the latest times', async () => {
  draw('unconfirmed');
  await press('recovery.action');
  await press('recovery.cancel');
  expect(host.querySelector('dialog')).not.toBeNull();

  await press('recovery.demo.savedChanged');
  expect(host.querySelector('dialog')).toBeNull();
  expect(status()).toMatchObject({ answer: '1', takesFocus: 'true' });

  held.testID = 'recovery.action';
  await press('recovery.action');
  await press('recovery.demo.loads');
  expect(host.querySelector('output')?.dataset.shownBy).toBe('1');
  expect(status()).toMatchObject({ answer: '1', takesFocus: 'true' });
});
