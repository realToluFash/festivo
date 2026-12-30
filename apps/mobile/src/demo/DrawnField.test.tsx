// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { DrawnField } from './DrawnField.tsx';

interface Drawn {
  style: Record<string, unknown>[];
  onFocus: (event: unknown) => void;
  onBlur: (event: unknown) => void;
}
const field = vi.hoisted(() => ({ now: null as unknown }));
vi.mock('../components/Field.tsx', () => ({
  TextField: (props: unknown) => {
    field.now = props;
    return null;
  },
}));

const drawn = () => field.now as Drawn;
const box = () => Object.assign({}, ...drawn().style) as Record<string, unknown>;

it.each([
  ['the app’s own accent', false, tokens.colorAccent],
  ['red while it is wrong', true, tokens.colorBroken],
])('has its edge in %s while it is used, and its words stay', (_, wrong, ink) => {
  const heard = vi.fn();
  act(() =>
    createRoot(document.createElement('div')).render(
      <DrawnField accessibilityLabel="Venue name" wrong={wrong} onFocus={heard} onBlur={heard} />,
    ),
  );
  act(() => drawn().onFocus('in'));
  expect(box()).toMatchObject({ borderColor: ink, borderWidth: 2, paddingHorizontal: 12 });
  act(() => drawn().onBlur('out'));
  const [edge, inside] = wrong ? [2, 12] : [1, 13];
  expect(box()).toMatchObject({ borderWidth: edge, paddingHorizontal: inside });
  expect(box()['borderColor']).toBe(wrong ? tokens.colorBroken : tokens.colorFieldBorder);
  expect(heard.mock.calls).toEqual([['in'], ['out']]);
});
