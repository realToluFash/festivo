import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { VIEWERS, settingsPath } from './settings.ts';
import { twoFactorAt } from './rules.ts';

const tested = config();
const LINE = 'Nobody in your organisation can confirm this. Contact Soirely support.';
const MANAGED = 'ire.events is managed by another organisation. Contact Soirely support.';

async function open(path: string, words: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByText(words, {}, { timeout: 5000 });
}

function line(): HTMLElement | null {
  return document.querySelector('.demo-reference-line');
}

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('a refusal that sends you to Soirely support (sc-138902)', () => {
  it('shows the refused send’s reference, and copies exactly what it shows', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await open(twoFactorAt('nobody', 'refused-send'), LINE);

    expect(line()?.textContent).toBe('Reference A1B2-C3D4');
    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));

    expect(await screen.findByRole('button', { name: 'Copied' })).toBeDefined();
    expect(writeText).toHaveBeenCalledWith('A1B2-C3D4');
    expect(screen.getByRole('status').textContent).toBe('Copied');
    expect(screen.getByRole('link', { name: 'Email support@soirely.com' })).toBeDefined();
  });

  it('says Copied again on a second press, with a fresh node in the status region', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await open(twoFactorAt('nobody', 'refused-send'), LINE);

    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
    const first = screen.getByRole('status').firstElementChild;

    fireEvent.click(screen.getByRole('button', { name: 'Copied' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status').firstElementChild).not.toBe(first));
    expect(screen.getByRole('status').textContent).toBe('Copied');
  });

  it('reaches it from Send the codes once nobody is left to confirm', async () => {
    await open(twoFactorAt('start'), 'Send the codes');
    fireEvent.click(screen.getByRole('switch', { name: 'Demo: nobody left to confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send the codes' }));

    expect(await screen.findByText(LINE, {}, { timeout: 5000 })).toBeDefined();
    expect(line()?.textContent).toBe('Reference A1B2-C3D4');
  });

  it('shows it after a refused ask too', async () => {
    await open(twoFactorAt('nobody', 'refused-ask'), LINE);

    expect(line()?.textContent).toBe('Reference A1B2-C3D4');
  });

  it('shows no line when the page opens that way, or the refusal had no id', async () => {
    await open(twoFactorAt('nobody'), LINE);
    expect(line()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy reference' })).toBeNull();
    cleanup();

    await open(twoFactorAt('nobody', 'refused-send-no-id'), LINE);
    expect(line()).toBeNull();
  });

  it('keeps Copy reference as it is when the browser refuses the clipboard', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await open(twoFactorAt('nobody', 'refused-ask'), LINE);

    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: 'Copy reference' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows the reference under Members’ managed refusal, and none when it had no id', async () => {
    await open(settingsPath('members', VIEWERS.julien, 'claimManaged'), MANAGED);
    expect(line()?.textContent).toBe('Reference A1B2-C3D4');
    cleanup();

    await open(settingsPath('members', VIEWERS.julien, 'claimManagedNoReference'), MANAGED);
    expect(line()).toBeNull();
  });
});
