import { ApiError, type CheckIn } from '@soirely/api-client';
import { __freshConnection, connection } from '@soirely/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { api } from '../api.ts';
import { doorAccessRefused, doorSignInRequired, followDoor, listForScan } from './doorRead.ts';

type TopicListener = (message?: { data: string | null }) => void;

const sources = vi.hoisted(() => [] as Map<string, TopicListener>[]);

vi.mock('../api.ts', () => ({
  api: {
    checkIn: vi.fn<(eventId: string, signal?: AbortSignal) => Promise<CheckIn>>(),
    checkInSubscription: async () => ({
      token: 'door',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    }),
  },
}));
vi.mock('../config.ts', () => ({ config: { mercureUrl: 'http://hub.test/.well-known/mercure' } }));
vi.mock('react-native-sse', () => ({
  default: class {
    private listeners = new Map<string, TopicListener>();
    constructor() {
      sources.push(this.listeners);
    }
    addEventListener(type: string, listener: TopicListener) {
      this.listeners.set(type, listener);
    }
    close() {}
  },
}));

const request = vi.mocked(api.checkIn);
const stops: (() => void)[] = [];

function watch(hasList = true) {
  const shown = vi.fn();
  const failed = vi.fn(() => undefined);
  const door = followDoor('event', { hasList: () => hasList, shown, failed });
  stops.push(door.stop);
  return { ...door, shown, failed };
}

function listWithSeat(seat: number): CheckIn {
  return {
    state: 'open',
    opensAt: '2026-12-23T18:00:00+01:00',
    timeZone: 'Africa/Lagos',
    count: { attended: 0, expected: 1 },
    seated: true,
    guests: [
      {
        id: 'ines',
        fullName: 'Inês Duarte',
        reply: 'coming',
        repliedAt: null,
        code: null,
        walkIn: false,
        arrival: null,
        seat: { kind: 'table', name: 'Table 4', seat, section: null },
        companions: [],
      },
    ],
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset();
  sources.length = 0;
  __freshConnection();
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});

it('runs one more read when the chair moves during an earlier snapshot', async () => {
  const first = Promise.withResolvers<CheckIn>();
  const seventh = listWithSeat(7);
  const eighth = listWithSeat(8);
  request.mockReturnValueOnce(first.promise).mockResolvedValueOnce(eighth);
  const { read, shown } = watch();

  const earlier = read();
  const later = read();
  const sameUpdate = read();
  expect(request).toHaveBeenCalledTimes(1);

  first.resolve(seventh);
  await expect(earlier).resolves.toBe(seventh);
  await expect(later).resolves.toBe(eighth);
  await expect(sameUpdate).resolves.toBe(eighth);
  expect(shown.mock.calls).toEqual([[seventh], [eighth]]);
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([403, 404])('closes both door screens on %i and discards a late list', async (status) => {
  const late = Promise.withResolvers<CheckIn>();
  const refusal = new ApiError({ type: 'about:blank', title: 'Unavailable', status });
  request.mockReturnValueOnce(late.promise).mockRejectedValueOnce(refusal);
  const checkIn = watch();
  const scanner = watch();

  const pending = checkIn.read();
  await expect(scanner.read()).resolves.toBeNull();
  late.resolve(listWithSeat(7));

  await expect(pending).resolves.toBeNull();
  await expect(checkIn.read()).resolves.toBeNull();
  expect(checkIn.shown).not.toHaveBeenCalled();
  expect(checkIn.failed).toHaveBeenCalledExactlyOnceWith(refusal);
  expect(scanner.failed).toHaveBeenCalledExactlyOnceWith(refusal);
  expect(doorAccessRefused(refusal)).toBe(true);
  expect(doorSignInRequired(refusal)).toBe(false);
});

it('distinguishes a sign-in refusal from an unavailable event', async () => {
  const refusal = new ApiError({ type: 'about:blank', title: 'Sign in', status: 401 });
  request.mockRejectedValueOnce(refusal);
  const door = watch();

  await expect(door.read()).resolves.toBeNull();
  expect(door.failed).toHaveBeenCalledExactlyOnceWith(refusal);
  expect(doorAccessRefused(refusal)).toBe(false);
  expect(doorSignInRequired(refusal)).toBe(true);
});

it('keeps the door open after a missing guest when the list still reads', async () => {
  const missing = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  const list = listWithSeat(7);
  request.mockResolvedValueOnce(list);
  const door = watch();

  await expect(door.afterFailedWrite(missing)).resolves.toBe('open');
  expect(door.shown).toHaveBeenCalledExactlyOnceWith(list);
  expect(door.failed).not.toHaveBeenCalled();
});

it('closes both door screens when a missing guest is followed by a missing list', async () => {
  const missing = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  request.mockRejectedValueOnce(missing);
  const checkIn = watch();
  const scanner = watch();

  await expect(scanner.afterFailedWrite(missing)).resolves.toBe('closed');
  expect(scanner.failed).toHaveBeenCalledExactlyOnceWith(missing);
  expect(checkIn.failed).toHaveBeenCalledExactlyOnceWith(missing);
  await expect(checkIn.read()).resolves.toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it('leaves sign-in failures to the sign-in flow without trying the list', async () => {
  const missing = new ApiError({ type: 'about:blank', title: 'Sign in', status: 401 });
  const door = watch();

  await expect(door.afterFailedWrite(missing)).resolves.toBe('closed');
  expect(request).not.toHaveBeenCalled();
});

it('aborts an unanswered refresh and lets the queued read catch up', async () => {
  const fresh = listWithSeat(8);
  const hanging = Promise.withResolvers<CheckIn>();
  request.mockReturnValueOnce(hanging.promise).mockResolvedValueOnce(fresh);
  const { read, shown } = watch();

  const earlier = read();
  const later = read();
  await vi.advanceTimersByTimeAsync(4_500);
  await expect(earlier).resolves.toBeUndefined();
  expect(request.mock.calls[0]?.[1]?.aborted).toBe(true);
  await expect(later).resolves.toBeUndefined();
  await vi.advanceTimersByTimeAsync(2_999);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(shown.mock.calls).toEqual([[fresh]]);
});

it('retries a timed-out refresh on an open live line and lets a slow answer finish', async () => {
  const older = listWithSeat(7);
  const fresh = listWithSeat(8);
  const hanging = Promise.withResolvers<CheckIn>();
  const slow = Promise.withResolvers<CheckIn>();
  request
    .mockResolvedValueOnce(older)
    .mockReturnValueOnce(hanging.promise)
    .mockReturnValueOnce(slow.promise);
  const { shown } = watch();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('open')!();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('message')!({ data: null });

  await vi.advanceTimersByTimeAsync(7_499);
  expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[1]?.[1]?.aborted).toBe(true);

  await vi.advanceTimersByTimeAsync(4_600);
  expect(request.mock.calls[2]?.[1]?.aborted).toBe(false);
  slow.resolve(fresh);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(shown.mock.calls).toEqual([[older], [fresh]]);
  expect(request).toHaveBeenCalledTimes(3);
});

it('retries a server error on an open live line and cancels retries on refusal', async () => {
  const older = listWithSeat(7);
  const unavailable = new ApiError({ type: 'about:blank', title: 'Unavailable', status: 503 });
  const refused = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  request
    .mockResolvedValueOnce(older)
    .mockRejectedValueOnce(unavailable)
    .mockRejectedValueOnce(refused);
  const { shown, failed } = watch();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('open')!();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('message')!({ data: null });

  await vi.advanceTimersByTimeAsync(2_999);
  expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(12_001);
  expect(failed.mock.calls).toEqual([[unavailable], [refused]]);
  expect(shown.mock.calls).toEqual([[older]]);
  expect(request).toHaveBeenCalledTimes(3);
});

it('retries on an open live line even when the device clock moves back', async () => {
  const older = listWithSeat(7);
  const fresh = listWithSeat(8);
  const unavailable = new ApiError({ type: 'about:blank', title: 'Unavailable', status: 503 });
  request
    .mockResolvedValueOnce(older)
    .mockRejectedValueOnce(unavailable)
    .mockResolvedValueOnce(fresh);
  const door = watch();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('open')!();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('message')!({ data: null });
  await vi.advanceTimersByTimeAsync(0);
  expect(door.failed).toHaveBeenCalledExactlyOnceWith(unavailable);

  vi.setSystemTime(Date.now() - 2_000);
  await vi.advanceTimersByTimeAsync(2_999);
  expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(door.shown.mock.calls).toEqual([[older], [fresh]]);
});

it.each([403, 404])(
  'closes both door screens on a refused write (%i) during a server retry',
  async (status) => {
    const unavailable = new ApiError({ type: 'about:blank', title: 'Unavailable', status: 503 });
    const refused = new ApiError({ type: 'about:blank', title: 'Not found', status });
    request.mockRejectedValueOnce(unavailable).mockRejectedValueOnce(refused);
    const checkIn = watch();
    const scanner = watch();
    const writer = status === 403 ? checkIn : scanner;

    await writer.read();
    await expect(writer.afterFailedWrite(refused)).resolves.toBe('closed');
    expect(checkIn.failed).toHaveBeenLastCalledWith(refused);
    expect(scanner.failed).toHaveBeenLastCalledWith(refused);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(request).toHaveBeenCalledTimes(2);
  },
);

it('cannot confirm the door after a refused write when the verifying read gets a 503', async () => {
  const unavailable = new ApiError({ type: 'about:blank', title: 'Unavailable', status: 503 });
  const refused = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  request.mockRejectedValueOnce(unavailable).mockRejectedValueOnce(refused);
  const door = watch();

  await expect(door.afterFailedWrite(refused)).resolves.toBe('unchecked');
  await vi.advanceTimersByTimeAsync(3_000);
  expect(door.failed.mock.calls).toEqual([[unavailable], [refused]]);
  await expect(door.afterFailedWrite(refused)).resolves.toBe('closed');
});

it('cannot confirm the door after a refused write when the device drops during the verifying read', async () => {
  const hanging = Promise.withResolvers<CheckIn>();
  const next = Promise.withResolvers<CheckIn>();
  const refused = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  request.mockReturnValueOnce(hanging.promise).mockReturnValueOnce(next.promise);
  const door = watch();

  const verification = door.afterFailedWrite(refused);
  connection.deviceOffline();
  connection.deviceOnline();
  await expect(verification).resolves.toBe('unchecked');
  expect(door.failed).not.toHaveBeenCalled();
  next.reject(refused);
  await vi.advanceTimersByTimeAsync(0);
  expect(door.failed).toHaveBeenCalledExactlyOnceWith(refused);
});

it('uses an already queued read to verify a refused write after a refresh times out', async () => {
  const hanging = Promise.withResolvers<CheckIn>();
  const refused = new ApiError({ type: 'about:blank', title: 'Unavailable', status: 403 });
  request.mockReturnValueOnce(hanging.promise).mockRejectedValueOnce(refused);
  const door = watch();

  const active = door.read();
  const queued = door.read();
  const verification = door.afterFailedWrite(refused);
  await vi.advanceTimersByTimeAsync(4_500);

  await expect(active).resolves.toBeUndefined();
  await expect(queued).resolves.toBeNull();
  await expect(verification).resolves.toBe('closed');
  expect(door.failed).toHaveBeenLastCalledWith(refused);
  expect(request).toHaveBeenCalledTimes(2);
});

it('waits a full polling interval after a 429 despite polling and live updates', async () => {
  const limited = new ApiError({ type: 'about:blank', title: 'Too many requests', status: 429 });
  const list = listWithSeat(7);
  request.mockResolvedValueOnce(list).mockRejectedValueOnce(limited).mockResolvedValueOnce(list);
  const door = watch();
  await door.read();
  await vi.advanceTimersByTimeAsync(1_000);
  await door.read();

  await vi.advanceTimersByTimeAsync(4_999);
  sources[0]!.get('open')!();
  sources[0]!.get('message')!({ data: null });
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(2);

  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(3);
  expect(door.shown.mock.calls).toEqual([[list], [list]]);
});

it('waits for the rate-limited read before answering a refused write and closing both screens', async () => {
  const limited = new ApiError({ type: 'about:blank', title: 'Too many requests', status: 429 });
  const refused = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  const retry = Promise.withResolvers<CheckIn>();
  request.mockResolvedValue(listWithSeat(7));
  const checkIn = watch();
  const scanner = watch();
  const answered = vi.fn();

  await vi.advanceTimersByTimeAsync(0);
  for (const source of sources) source.get('open')!();
  await vi.advanceTimersByTimeAsync(0);
  request.mockReset().mockRejectedValueOnce(limited).mockReturnValueOnce(retry.promise);
  await scanner.read();
  const verification = scanner.afterFailedWrite(refused).then(answered);
  await vi.advanceTimersByTimeAsync(4_999);
  expect(request).toHaveBeenCalledTimes(1);
  expect(answered).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(2);
  expect(answered).not.toHaveBeenCalled();
  retry.reject(refused);
  await verification;
  expect(answered).toHaveBeenCalledExactlyOnceWith('closed');
  expect(checkIn.failed).toHaveBeenCalledExactlyOnceWith(refused);
  expect(scanner.failed).toHaveBeenLastCalledWith(refused);
});

it('finishes write verification when the door closes during the rate-limit wait', async () => {
  const limited = new ApiError({ type: 'about:blank', title: 'Too many requests', status: 429 });
  const refused = new ApiError({ type: 'about:blank', title: 'Not found', status: 404 });
  request.mockRejectedValueOnce(limited);
  const door = watch();

  await door.read();
  const verification = door.afterFailedWrite(refused);
  await vi.advanceTimersByTimeAsync(0);
  door.stop();
  await expect(verification).resolves.toBe('closed');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(request).toHaveBeenCalledTimes(1);
});

it('starts a fresh read on deviceBack with the live line still open and ignores a late older answer', async () => {
  const older = listWithSeat(7);
  const fresh = listWithSeat(8);
  const hanging = Promise.withResolvers<CheckIn>();
  request
    .mockResolvedValueOnce(older)
    .mockReturnValueOnce(hanging.promise)
    .mockResolvedValueOnce(fresh);
  const { read, shown, failed } = watch();
  await vi.advanceTimersByTimeAsync(0);
  sources[0]!.get('open')!();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(request).toHaveBeenCalledTimes(1);

  const earlier = read();
  connection.deviceOffline();
  connection.deviceOnline();
  await vi.advanceTimersByTimeAsync(0);
  expect(request.mock.calls[1]?.[1]?.aborted).toBe(true);
  expect(shown.mock.calls).toEqual([[older], [fresh]]);

  hanging.resolve(older);
  await expect(earlier).resolves.toBeUndefined();
  expect(shown.mock.calls).toEqual([[older], [fresh]]);
  expect(failed).not.toHaveBeenCalled();
});

it('lets the first download take longer than a refresh', async () => {
  const fresh = listWithSeat(7);
  const loading = Promise.withResolvers<CheckIn>();
  request.mockReturnValueOnce(loading.promise);
  const { read, shown } = watch(false);

  const first = read();
  await vi.advanceTimersByTimeAsync(4_800);
  expect(request.mock.calls[0]?.[1]?.aborted).toBe(false);
  loading.resolve(fresh);
  await expect(first).resolves.toBe(fresh);
  expect(shown).toHaveBeenCalledWith(fresh);
});

it('uses the saved chair from a fresh online read', async () => {
  const kept = listWithSeat(3);
  const fresh = listWithSeat(7);
  await expect(
    listForScan(
      () => kept,
      false,
      async () => fresh,
    ),
  ).resolves.toBe(fresh);
});

it('uses the downloaded chair immediately when already offline', async () => {
  const kept = listWithSeat(3);
  const read = vi.fn();
  await expect(listForScan(() => kept, true, read)).resolves.toBe(kept);
  expect(read).not.toHaveBeenCalled();
});

it('uses the downloaded chair after a short wait and lets the live read finish', async () => {
  vi.useFakeTimers();
  const kept = listWithSeat(3);
  const fresh = listWithSeat(7);
  const loading = Promise.withResolvers<CheckIn>();
  request.mockReturnValueOnce(loading.promise);
  const { read, shown } = watch();
  const scan = listForScan(() => kept, false, read);

  await vi.advanceTimersByTimeAsync(2_000);
  await expect(scan).resolves.toBe(kept);
  loading.resolve(fresh);
  await vi.advanceTimersByTimeAsync(0);
  expect(shown).toHaveBeenCalledWith(fresh);
});

it('does not use downloaded seats after the API refuses access', async () => {
  const kept = vi.fn(() => listWithSeat(3));
  await expect(listForScan(kept, false, async () => null)).resolves.toBeNull();
  expect(kept).not.toHaveBeenCalled();
});
