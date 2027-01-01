// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AskGuests } from './AskPage.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, closeAsk, openAsk, viewNow } from './nextNow.ts';
import { startOf } from './nextStates.ts';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('../../components/RadioMark.tsx', () => ({ RadioMark: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Mark: () => null,
  Words: () => null,
  useStacked: () => false,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ testID }: { testID: string }) => <button type="button" data-testid={testID} />,
}));
vi.mock('../WholeLine.tsx', () => ({ Wording: () => null }));
vi.mock('../writeToGuests/WriteSpeech.tsx', () => {
  const t = (key: string) => key;
  const speech = { t, i18n: { t }, locale: 'en-GB' };

  return { useSpeech: () => speech };
});
vi.mock('./nextWords.ts', () => ({
  flagsOf: () => [],
  refusedWords: () => '',
  seatOf: () => '',
  spoken: () => '',
  storyWords: () => ({ seatSaid: () => '' }),
}));
vi.mock('./NextKit.tsx', () => ({
  Card: ({ children, testID }: { children: ReactNode; testID: string }) => (
    <section data-testid={testID}>{children}</section>
  ),
  Flags: () => null,
  Hair: () => null,
  INK2: '',
  Press: () => null,
  Strip: ({ testID }: { testID?: string }) => <p data-testid={testID} />,
  useLanding: () => () => undefined,
}));

let host: HTMLElement;
let root: Root;

const show = (now: Now, two: boolean) =>
  act(
    () =>
      now.ask != null &&
      root.render(<AskGuests {...{ now, two }} ask={now.ask} acts={{} as NextActs} />),
  );
const has = (testID: string) => host.querySelector(`[data-testid="${testID}"]`) != null;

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

it.each([
  ['one column', false],
  ['two columns', true],
])('leaves out of a question opened again who the floor lead chose for, in %s', (_, two) => {
  const late = startOf('lead-chose').now;
  show(late, two);
  expect(has('next.late.kunle')).toBe(true);
  expect(has('next.asked.remi')).toBe(true);

  const closed = closeAsk(late);
  const [ask] = viewNow(closed).asks;
  if (ask == null) throw new Error('Nobody is left to ask.');
  show(openAsk(closed, ask), two);
  expect(has('next.asked.kunle')).toBe(false);
  expect(has('next.asked.remi')).toBe(true);
});
