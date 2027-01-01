// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { HeldMoment } from './HeldMoment.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    accessibilityRole,
    accessibilityState,
    accessibilityLabel,
  }: {
    children: ReactNode;
    accessibilityRole: string;
    accessibilityState: { disabled: boolean };
    accessibilityLabel: string;
  }) => (
    <div
      role={accessibilityRole}
      aria-disabled={accessibilityState.disabled}
      aria-label={accessibilityLabel}
    >
      {children}
    </div>
  ),
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => children,
}));

describe('the date and time boxes while Schedule waits (sc-219202)', () => {
  it('reads each value as an unavailable button', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <>
          <HeldMoment label="Date" mode="date" value="2026-11-05" locale="en-GB" testID="date" />
          <HeldMoment label="Time" mode="time" value="09:00" locale="en-GB" testID="time" />
        </>,
      ),
    );
    const boxes = [...host.querySelectorAll('[role="button"]')];

    expect(boxes.map((box) => box.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    expect(boxes[0]?.getAttribute('aria-label')).toMatch(/^Date, .*2026/u);
    expect(boxes[1]?.getAttribute('aria-label')).toBe('Time, 09:00');
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it('takes the place of the live boxes only while Schedule waits', () => {
    const overlays = readFileSync(join('src', 'demo', 'messages', 'MessagesOverlays.tsx'), 'utf8');
    const [held = '', live = ''] = overlays
      .slice(overlays.indexOf('{waiting ? ('), overlays.indexOf('{wrong ? ('))
      .split(') : (');

    expect(held.match(/<HeldMoment/gu)).toHaveLength(2);
    expect(held).not.toContain('<MomentBox');
    expect(live.match(/<MomentBox/gu)).toHaveLength(2);
  });
});
