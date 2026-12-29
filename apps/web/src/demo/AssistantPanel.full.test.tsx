import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

vi.mock('./assistantPanel.ts', async (actual) => ({
  ...(await actual<typeof import('./assistantPanel.ts')>()),
  isFull: (messages: number) => messages >= 1,
}));

const tested = config();
const panel = () => screen.getByRole('complementary', { name: 'Assistant' });

describe('a cut-off turn that fills the conversation (sc-3988)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('offers Start again and no Try again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/demo/guests?assistant=empty'] })}
      />,
    );
    const aside = await screen.findByRole('complementary', { name: 'Assistant' });

    fireEvent.change(within(aside).getByRole('combobox'), { target: { value: 'cutOff' } });
    const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });
    fireEvent.change(input, { target: { value: 'Who still needs a seat?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await act(() => vi.advanceTimersByTimeAsync(3000));

    expect(
      within(panel()).getByText('The answer was cut off.', { selector: '.ap-cut > p' }),
    ).toBeDefined();
    expect(within(panel()).getAllByRole('button', { name: 'Start again' }).length).toBeGreaterThan(
      0,
    );
    expect(within(panel()).queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
