// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ReachView } from '../messages/Reach.ts';
import { GuestReach } from './GuestReach.tsx';
import { REACHED, REACH_VIEWS, RW, type ReachStep, reachStepOf } from './guestReachRules.ts';

const device = vi.hoisted(() => ({
  left: 0,
  systemBack: null as (() => void) | null,
}));
const { Box, Press } = vi.hoisted(() => ({
  Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Press: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button type="button" onClick={onPress}>
      {label}
    </button>
  ),
}));

vi.mock('react-native', () => ({
  View: Box,
  ScrollView: Box,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children, accessibilityRole }: { children?: ReactNode; accessibilityRole?: string }) =>
    accessibilityRole === 'header' ? <h1>{children}</h1> : <p>{children}</p>,
}));
vi.mock('../../components/Buttons.tsx', () => ({ SecondaryButton: Press }));
vi.mock('../../components/messages/BigButton.tsx', () => ({ BigButton: Press }));
vi.mock('../../components/Summary.tsx', () => ({ TextAction: Press }));
vi.mock('../../components/SettingsParts.tsx', () => ({
  Back: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <Press label={`Back, ${label}`} onPress={onPress} />
  ),
  Card: Box,
  CardHead: ({ title, line }: { title: string; line: string }) => (
    <p>
      {title} {line}
    </p>
  ),
}));
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (active: boolean, onBack: () => void) => {
    device.systemBack = active ? onBack : null;
  },
}));
vi.mock('../DemoScreen.tsx', () => ({
  goBack: () => {
    device.left += 1;
  },
}));
vi.mock('../messages/WhoReached.tsx', () => ({
  WhoReached: ({
    view,
    head,
    demo,
    below,
  }: {
    view: ReachView;
    head: ReactNode;
    demo: ReactNode;
    below: ReactNode;
  }) => (
    <div>
      {head}
      <p>{view.title}</p>
      {demo}
      <ul>
        {view.groups.flatMap(({ people }) =>
          people.map(({ key, name }) => <li key={key}>{name}</li>),
        )}
      </ul>
      {below}
    </div>
  ),
}));

let root: Root;
let page: HTMLElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.left = 0;
  page = document.createElement('div');
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const open = (from: ReachStep) => act(() => root.render(<GuestReach from={from} />));
const title = () => page.querySelector('h1')?.textContent;
const rows = () => Array.from(page.querySelectorAll('li')).map(({ textContent }) => textContent);
function press(label: string): void {
  const button = Array.from(page.querySelectorAll('button')).find(
    (one) => one.textContent === label,
  );
  if (button == null) throw new Error(`No ${label}`);
  act(() => button.click());
}

describe('who a change reached, once guests have Soirely Guest (sc-221904)', () => {
  it('opens everyone on a page of its own, and Back returns to the change', () => {
    open('reach');
    expect(title()).toBe(RW.change);
    expect(rows()).toEqual(['Tomi Bright', 'Leo Marchetti', ...REACHED.slice(0, 2)]);

    press(RW.seeAll);
    expect(title()).toBe(RW.reached);
    expect(page.textContent).toContain(RW.allTitle);
    expect(rows()).toEqual(REACHED);

    press(`Back, ${RW.change}`);
    expect(title()).toBe(RW.change);
    expect(device.left).toBe(0);

    press(`Back, ${RW.messages}`);
    expect(device.left).toBe(1);
  });

  it('gives Android’s Back the same step, and leaves by it only from the change', () => {
    open('all');
    act(() => device.systemBack?.());

    expect(title()).toBe(RW.change);
    expect(device.systemBack).toBeNull();
  });

  it('shows the cost before one guest is sent it, and what is left after', () => {
    open('cost');
    expect(page.textContent).toContain(`${RW.have}${RW.before}`);

    press(RW.send);
    expect(title()).toBe(RW.sentTitle);
    expect(rows()).toEqual([RW.guest]);
    expect(page.textContent).toContain(`${RW.have}${RW.after}`);

    press(RW.whole);
    expect(title()).toBe(RW.change);
  });

  it('sends nothing on Not now', () => {
    open('cost');
    press(RW.notNow);

    expect(title()).toBe(RW.change);
  });

  it('counts 29 of 31, each guest once, and names no channel', () => {
    const { parts, groups } = REACH_VIEWS.reach;
    expect(parts.map(({ count }) => count)).toEqual([29, 2]);
    expect(new Set(REACHED).size).toBe(29);
    for (const { people } of [...groups, ...REACH_VIEWS.all.groups, ...REACH_VIEWS.sent.groups])
      for (const { lines } of people)
        expect([[RW.reached], [RW.notReached]]).toContainEqual(lines.map(({ word }) => word));
  });

  it('opens on the change for a step it does not know', () => {
    expect(reachStepOf('nowhere')).toBe('reach');
    expect(reachStepOf('all')).toBe('all');
  });
});
