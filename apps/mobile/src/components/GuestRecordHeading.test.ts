import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { GuestRecordHeading } from './GuestRecordHeading.tsx';

vi.mock('react-native', () => ({
  View: ({
    accessible,
    accessibilityRole,
    accessibilityLabel,
    children,
  }: {
    accessible?: boolean;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    children: ReactNode;
  }) =>
    createElement(
      'div',
      {
        role: accessible && accessibilityRole === 'header' ? 'heading' : undefined,
        'aria-label': accessibilityLabel,
      },
      children,
    ),
}));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children: ReactNode }) => children }));

it.each([
  { name: 'Nadia Haddad', holderLabel: undefined, expected: 'Nadia Haddad' },
  {
    name: 'Dr Emeka Nwosu',
    holderLabel: 'Invitation holder',
    expected: 'Dr Emeka Nwosu, Invitation holder',
  },
])('gives the heading the accessible label "$expected"', ({ name, holderLabel, expected }) => {
  const heading = renderToStaticMarkup(createElement(GuestRecordHeading, { name, holderLabel }));

  expect(heading).toContain(`role="heading" aria-label="${expected}"`);
});
