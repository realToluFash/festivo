import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { LONGEST_NAME } from './messagesTo.ts';
import { rowIsTight } from './toRowRoom.ts';
import { carriedTo } from './guestsRemindOpen.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function toRow(path: string): Promise<HTMLElement> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
  const bell = await screen.findByRole('button', { name: /^(Notifications|Notificações)/u }, WAIT);
  const row = bell.closest<HTMLElement>('.mg-to-row');

  expect(row).not.toBeNull();

  return row!;
}

function follows(first: Element, then: Element): boolean {
  return (first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('the To row measured at full width (sc-162660)', () => {
  it('is tight only where the row runs past its own edge', () => {
    expect(rowIsTight({ scrollWidth: 420, clientWidth: 420 })).toBe(false);
    expect(rowIsTight({ scrollWidth: 421, clientWidth: 420 })).toBe(true);
  });
});

describe('New message opened from Guests (sc-162660)', () => {
  it('carries ?assistant= and ?locale= and nothing else', () => {
    const from = new URLSearchParams('state=remind&assistant=closed&locale=pt');

    expect(carriedTo(AT, from)).toBe(`${AT}?assistant=closed&locale=pt`);
    expect(carriedTo(AT, new URLSearchParams('state=remind'))).toBe(AT);
  });
});

describe('New message’s To row with Assistant before the bell (sc-162660)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it(
    'puts the pill, Assistant and the bell in the row, in that order, and Assistant opens the panel',
    SLOW,
    async () => {
      const row = await toRow(`${AT}?state=toRowAll&assistant=closed`);
      const pill = within(row).getByRole('button', { name: /^All guests · / });
      const assistant = within(row).getByRole('button', { name: 'Assistant' });
      const bell = within(row).getByRole('button', { name: /^Notifications/u });

      expect(follows(pill, assistant)).toBe(true);
      expect(follows(assistant, bell)).toBe(true);
      expect(screen.getAllByRole('button', { name: 'Assistant' })).toHaveLength(1);

      fireEvent.click(assistant);
      expect(await screen.findByRole('complementary', { name: 'Assistant' })).toBeDefined();
    },
  );

  it('says the row in Portuguese with ?locale=pt', SLOW, async () => {
    const row = await toRow(`${AT}?state=toRowAll&assistant=closed&locale=pt`);

    expect(row.getAttribute('lang')).toBe('pt');
    expect(within(row).getByText('Para')).toBeDefined();
    expect(within(row).getByRole('button', { name: /^Todos os convidados · / })).toBeDefined();
    expect(within(row).getByRole('button', { name: 'Assistente' })).toBeDefined();
  });

  it('shows the sparkle alone where the row has no room, still named Assistant', SLOW, async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
    const row = await toRow(`${AT}?state=toRowAll&assistant=closed&locale=pt`);

    expect(row.classList.contains('is-tight')).toBe(true);
    expect(within(row).getByRole('button', { name: 'Assistente' })).toBeDefined();
  });

  it('keeps Assistant’s word where the row has room', SLOW, async () => {
    const row = await toRow(`${AT}?state=toRowAll&assistant=closed`);

    expect(row.classList.contains('is-tight')).toBe(false);
  });

  it('gives a 60-character saved audience its whole name in the pill', SLOW, async () => {
    expect(LONGEST_NAME).toHaveLength(60);
    const row = await toRow(`${AT}?state=toRowSaved&assistant=closed`);
    const pill = row.querySelector<HTMLElement>('.mg-to-words');

    expect(pill?.textContent?.startsWith(LONGEST_NAME)).toBe(true);
    expect(pill?.textContent).not.toContain('…');
  });

  it('puts the unavailable line in the row with Assistant disabled', SLOW, async () => {
    const row = await toRow(`${AT}?state=toRowAll&assistant=unavailable&locale=pt`);
    const assistant = within(row).getByRole('button', { name: 'Assistente' });

    expect(assistant.hasAttribute('disabled')).toBe(true);
    expect(within(row).getByText('O assistente não está disponível neste momento.')).toBeDefined();
  });

  it('shows Assistant before the bell without ?assistant=, as the product does', SLOW, async () => {
    const row = await toRow(`${AT}?state=toRowAll`);
    const assistant = within(row).getByRole('button', { name: 'Assistant' });
    const bell = within(row).getByRole('button', { name: /^Notifications/u });

    expect(follows(assistant, bell)).toBe(true);
  });

  it('shows no Assistant with ?assistant=off', SLOW, async () => {
    const row = await toRow(`${AT}?state=toRowAll&assistant=off`);

    expect(within(row).queryByRole('button', { name: 'Assistant' })).toBeNull();
  });

  it(
    'opens from Guests’ Send reminder with Assistant and in the language asked',
    SLOW,
    async () => {
      const row = await toRow('/demo/guests/many?state=remindAll&assistant=closed&locale=pt');

      expect(row.getAttribute('lang')).toBe('pt');
      expect(within(row).getByText('Para')).toBeDefined();
      expect(within(row).getByRole('button', { name: 'Assistente' })).toBeDefined();
    },
  );

  it('measures the invitation’s To row the same way', SLOW, async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
    const row = await toRow(`${AT}?state=inviteWrite&assistant=closed`);

    expect(row.classList.contains('is-tight')).toBe(true);
    expect(within(row).getByRole('button', { name: 'Assistant' })).toBeDefined();
  });
});
