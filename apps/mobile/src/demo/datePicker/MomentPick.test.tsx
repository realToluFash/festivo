// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type { Begins } from '../../components/datePicker/DatePickerCard.tsx';
import { LinkOpens, linkOpening, useLinkedPress } from './linkOpens.ts';
import { PickerLayer } from './MomentPick.tsx';

const drawn = vi.hoisted(() => ({ begins: [] as unknown[], swipes: [] as [string, unknown][] }));

vi.mock('../../components/datePicker/DatePickerCard.tsx', () => ({
  DatePickerCard: ({ begins }: { begins: Begins | null }) => {
    drawn.begins.push(begins);

    return null;
  },
}));
vi.mock('../../components/MomentPick.tsx', () => ({ PickerLayer: () => <p>clock</p> }));
vi.mock('expo-router', () => {
  const stack = (name: string, parent?: object) => ({
    getParent: () => parent,
    setOptions: ({ gestureEnabled }: { gestureEnabled: boolean }) =>
      drawn.swipes.push([name, gestureEnabled]),
  });
  const demo = stack('demo', stack('root'));

  return { useNavigation: () => demo };
});

const FIELD = { date: '', time: '23:59' };

it('presses the form’s date once, opens on the link’s day, and leaves the next calendar to the form', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const day = { day: '2026-10-25' };
  const link = linkOpening(day);
  const pressed = vi.fn();
  const host = document.createElement('div');
  const root = createRoot(host);
  const Form = ({ mode }: { mode: 'date' | 'time' | null }) => {
    useLinkedPress(pressed);

    return mode == null ? null : (
      <PickerLayer
        picking={{ title: '', mode, field: FIELD, take: vi.fn() }}
        locale="en-GB"
        onClose={vi.fn()}
      />
    );
  };
  const show = (mode: 'date' | 'time' | null) =>
    act(() =>
      root.render(
        <LinkOpens.Provider value={link}>
          <Form mode={mode} />
        </LinkOpens.Provider>,
      ),
    );
  show(null);
  expect(pressed).toHaveBeenCalledTimes(1);
  show('time');
  expect(host.textContent).toBe('clock');
  expect(drawn.swipes).toEqual([]);

  show('date');
  expect(new Set(drawn.begins)).toEqual(new Set([day]));
  expect(drawn.swipes).toEqual([
    ['demo', false],
    ['root', false],
  ]);
  show(null);
  expect(drawn.swipes.slice(2)).toEqual([
    ['demo', true],
    ['root', true],
  ]);

  drawn.begins = [];
  show('date');
  expect(new Set(drawn.begins)).toEqual(new Set([null]));
  expect(pressed).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
