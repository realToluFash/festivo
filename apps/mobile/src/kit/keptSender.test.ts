import { createConnection } from '@soirely/domain';
import { describe, expect, it, vi } from 'vitest';

import { createKeptSender, sendKeptOnReturn } from './keptSender.ts';

describe('createKeptSender', () => {
  it('sends once for moments that arrive together, then once more for the one that came during the send', async () => {
    let release = (): void => undefined;
    const send = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const kept = createKeptSender();
    kept.use(send);
    const sendKept = kept.send;
    const first = sendKept();
    void sendKept();
    void sendKept();
    expect(send).toHaveBeenCalledTimes(1);
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(2);
    release();
    await first;
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('survives a send that throws and sends again at the next moment', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const kept = createKeptSender();
    kept.use(send);
    await kept.send();
    await kept.send();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sends nothing until it is given its send, then sends with the latest one', async () => {
    const before = vi.fn().mockResolvedValue(undefined);
    const after = vi.fn().mockResolvedValue(undefined);
    const kept = createKeptSender();
    await kept.send();
    kept.use(before);
    kept.use(after);
    await kept.send();
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });
});

describe('sendKeptOnReturn', () => {
  it('sends when the app comes to the front and when the network is back, not on other changes', () => {
    let listener: (next: string) => void = () => undefined;
    const remove = vi.fn();
    const appState = {
      addEventListener: (_: 'change', fn: (next: string) => void) => {
        listener = fn;

        return { remove };
      },
    };
    const connection = createConnection();
    const sendKept = vi.fn().mockResolvedValue(undefined);
    const stop = sendKeptOnReturn(sendKept, appState, connection);

    listener('background');
    expect(sendKept).not.toHaveBeenCalled();
    listener('active');
    expect(sendKept).toHaveBeenCalledTimes(1);
    listener('active');
    expect(sendKept).toHaveBeenCalledTimes(1);

    connection.deviceOffline();
    expect(sendKept).toHaveBeenCalledTimes(1);
    connection.deviceOnline();
    expect(sendKept).toHaveBeenCalledTimes(2);

    stop();
    expect(remove).toHaveBeenCalled();
    connection.deviceOffline();
    connection.deviceOnline();
    expect(sendKept).toHaveBeenCalledTimes(2);
  });
});
