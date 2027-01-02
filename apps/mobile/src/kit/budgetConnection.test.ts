import { createConnection } from '@soirely/domain';
import { describe, expect, it, vi } from 'vitest';

import { followConnection } from './budgetConnection.ts';

describe('the Budget follows the connection (sc-1300)', () => {
  it('stops being Live when the device goes offline, and reads again when it is back', () => {
    const connection = createConnection();
    const lost = vi.fn();
    const back = vi.fn();
    followConnection(connection, { lost, back });

    connection.deviceOffline();
    expect(lost).toHaveBeenCalledOnce();
    expect(back).not.toHaveBeenCalled();

    connection.deviceOnline('wifi');
    expect(back).toHaveBeenCalledOnce();
  });

  it('stops being Live when a request finds no connection', async () => {
    const connection = createConnection();
    const lost = vi.fn();
    followConnection(connection, { lost, back: vi.fn() });

    const failed = Promise.reject(new TypeError('Network request failed'));
    connection.observe(failed, { body: '{}' });
    await failed.catch(() => undefined);
    await Promise.resolve();

    expect(lost).toHaveBeenCalledOnce();
  });

  it('reads again on the first answer after a request falls silent, the device still online', async () => {
    vi.useFakeTimers();
    try {
      const connection = createConnection();
      const lost = vi.fn();
      const back = vi.fn();
      followConnection(connection, { lost, back });

      connection.observe(new Promise(() => undefined));
      vi.advanceTimersByTime(20_000);
      expect(lost).toHaveBeenCalledOnce();
      expect(back).not.toHaveBeenCalled();

      const answer = Promise.resolve();
      connection.observe(answer);
      await answer;
      await Promise.resolve();
      expect(back).toHaveBeenCalledOnce();

      const another = Promise.resolve();
      connection.observe(another);
      await another;
      await Promise.resolve();
      expect(back).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hears nothing once it stops following', () => {
    const connection = createConnection();
    const lost = vi.fn();
    const stop = followConnection(connection, { lost, back: vi.fn() });

    stop();
    connection.deviceOffline();

    expect(lost).not.toHaveBeenCalled();
  });
});
