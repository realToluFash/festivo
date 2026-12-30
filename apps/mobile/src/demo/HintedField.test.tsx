// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HintedField } from './HintedField.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: (props: { children: ReactNode; accessibilityElementsHidden?: boolean }) => (
    <div data-unheard={props.accessibilityElementsHidden}>{props.children}</div>
  ),
}));
vi.mock('../components/Field.tsx', () => ({
  TextField: (props: { placeholder: string; placeholderTextColor: string }) => (
    <input placeholder={props.placeholder} data-ink={props.placeholderTextColor} />
  ),
}));
vi.mock('../components/Text.tsx', () => ({
  Text: (props: { children: string; size: number; allowFontScaling: boolean }) => (
    <span data-size={props.size} data-scales={props.allowFontScaling}>
      {props.children}
    </span>
  ),
}));

let host: HTMLElement;
let root: Root;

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

const draw = (value: string, hint = '24') =>
  act(() =>
    root.render(
      <HintedField value={value} hint={hint} size={60} ink="grey" accessibilityLabel="Width" />,
    ),
  );

describe('a field that draws its own hint', () => {
  it('draws it at the size it is given while nothing is typed, and scales it no further', () => {
    draw('');
    const hint = host.querySelector('span');
    expect(hint?.textContent).toBe('24');
    expect(hint?.dataset).toMatchObject({ size: '60', scales: 'false' });
    draw('3.75');
    expect(host.querySelector('span')).toBeNull();
  });

  it('is heard once: the field keeps the hint, unseen, and the drawn one is not read', () => {
    draw('');
    const field = host.querySelector('input');
    expect(field?.placeholder).toBe('24');
    expect(field?.dataset.ink).toBe('transparent');
    expect(host.querySelector('span')?.parentElement?.dataset.unheard).toBe('true');
  });

  it('draws nothing over a field with no hint', () => {
    draw('', '');
    expect(host.querySelector('span')).toBeNull();
  });
});
