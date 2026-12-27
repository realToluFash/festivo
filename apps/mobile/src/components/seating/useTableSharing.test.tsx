// @vitest-environment jsdom
import { ApiError, ApiUnreachableError, type OrganisationEvent } from '@soirely/api-client';
import { getNetworkStateAsync } from 'expo-network';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../api.ts';
import { type TableSharing, useShareSend, useTableSharing } from './useTableSharing.ts';

vi.mock('../../api.ts', () => ({ api: { changeTableSharing: vi.fn() } }));
vi.mock('expo-network', () => ({ getNetworkStateAsync: vi.fn() }));

const event = {
  id: 'wedding',
  permissions: ['seating.read', 'seating.manage', 'messages.manage'],
} as unknown as OrganisationEvent;
const change = vi.fn();
const told = { reload: vi.fn(async () => null), offerTables: vi.fn() };
const adopt = vi.fn();
const dropReads = vi.fn();
const reread = vi.fn();
const write = vi.mocked(api.changeTableSharing);

let root: ReturnType<typeof createRoot>;
let sharing: TableSharing;
let share: ReturnType<typeof useShareSend>;

function Seating({ from }: { from: TableSharing }) {
  const sends = useShareSend({ eventId: event.id, sharing: from, adopt, dropReads, reread });
  useLayoutEffect(() => {
    share = sends;
  });

  return null;
}

function Screen({ inSeating }: { inSeating: boolean }) {
  const here = useTableSharing({ eventId: event.id, event, change, told });
  useLayoutEffect(() => {
    sharing = here;
  });

  return inSeating ? <Seating from={here} /> : null;
}

const draw = (inSeating = true) => act(() => root.render(<Screen inSeating={inSeating} />));
const press = (asking: 'share' | 'stop' = 'share') => {
  act(() => sharing.step({ type: 'ask', act: asking }));

  return act(() => share.send(async () => undefined));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  vi.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: true });
  write.mockResolvedValue({ plan: null } as never);
  root = createRoot(document.createElement('div'));
  draw();
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('sending the change (sc-209020)', () => {
  it('shares, shows the plan that came back, and offers the notice apart from it', async () => {
    await press();

    expect(write).toHaveBeenCalledExactlyOnceWith('wedding', { shared: true });
    expect(adopt).toHaveBeenCalledOnce();
    expect(sharing.standing).toMatchObject({ stage: 'known', asking: null, said: 'shared' });
    expect(told.offerTables).toHaveBeenCalledOnce();
    expect(told.reload).toHaveBeenCalledOnce();
  });

  it('stops without offering anything, and reads the banner again', async () => {
    await press('stop');

    expect(write).toHaveBeenCalledExactlyOnceWith('wedding', { shared: false });
    expect(sharing.standing.said).toBe('stopped');
    expect(told.offerTables).not.toHaveBeenCalled();
    expect(told.reload).toHaveBeenCalledOnce();
  });

  it('sends once for two presses before the first is drawn', async () => {
    act(() => sharing.step({ type: 'ask', act: 'share' }));
    await act(async () => {
      await Promise.all([share.send(async () => undefined), share.send(async () => undefined)]);
    });

    expect(write).toHaveBeenCalledOnce();
  });

  it('sends nothing with no connection, and says it failed', async () => {
    vi.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: false });
    await press();

    expect(write).not.toHaveBeenCalled();
    expect(sharing.standing).toMatchObject({ asking: 'share', failed: true });
  });

  it('claims nothing after a lost answer, and still does not after Overview and back', async () => {
    write.mockRejectedValue(new ApiUnreachableError(new TypeError('gone')));
    await press();
    expect(sharing.standing.stage).toBe('unsure');
    expect(dropReads).toHaveBeenCalledOnce();
    expect(reread).not.toHaveBeenCalled();

    draw(false);
    draw();
    expect(sharing.standing.stage).toBe('unsure');

    act(() => sharing.step({ type: 'read', shared: true }));
    expect(sharing.standing).toMatchObject({ stage: 'known', said: 'shared' });
    expect(told.offerTables).not.toHaveBeenCalled();
    expect(told.reload).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
  });

  it.each([
    ['an answer', () => undefined],
    ['a refusal', () => write.mockRejectedValue(new ApiUnreachableError(new TypeError('gone')))],
    [
      'no connection',
      () => vi.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: false }),
    ],
  ])('keeps the button sending until its words are said, with %s', async (_, arrange) => {
    arrange();
    let said = () => {};
    const words = new Promise<void>((resolve) => {
      said = resolve;
    });
    const sendingSaid = vi.fn(() => words);
    act(() => sharing.step({ type: 'ask', act: 'share' }));
    await act(async () => {
      void share.send(sendingSaid);
      await vi.waitFor(() => expect(sendingSaid).toHaveBeenCalledOnce());
    });
    expect(sharing.standing.stage).toBe('sending');

    await act(async () => said());
    expect(sharing.standing.stage).not.toBe('sending');
  });

  it('takes seating.manage alone off the event on a 403', async () => {
    write.mockRejectedValue(new ApiError({ type: 'about:blank', title: '', status: 403 }));
    await press();

    expect(sharing.standing).toMatchObject({ asking: null, refused: true });
    expect(change).toHaveBeenCalledExactlyOnceWith({
      ...event,
      permissions: ['seating.read', 'messages.manage'],
    });
  });

  it('closes an unanswered question when Seating is left', () => {
    act(() => sharing.step({ type: 'ask', act: 'share' }));
    act(() => sharing.setArriving(true));
    draw(false);

    expect(sharing.standing.asking).toBeNull();
    expect(sharing.arriving).toBe(false);
  });
});
