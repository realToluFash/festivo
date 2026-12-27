import { describe, expect, it } from 'vitest';

import { READINGS_KEPT_MS, createServerClock } from './serverClock.ts';

describe('createServerClock', () => {
  const device = Date.parse('2026-11-14T15:10:00Z');

  it('reads the device clock until a response says otherwise', () => {
    expect(
      createServerClock(() => device)
        .now()
        .toISOString(),
    ).toBe('2026-11-14T15:10:00.000Z');
  });

  it('corrects a device ten minutes fast by the Date header', () => {
    const clock = createServerClock(() => device);

    clock.observe('Sat, 14 Nov 2026 15:00:00 GMT');

    expect(clock.now().toISOString()).toBe('2026-11-14T15:00:00.000Z');
  });

  it('re-measures on every response', () => {
    let at = device;
    const clock = createServerClock(() => at);

    clock.observe('Sat, 14 Nov 2026 15:00:00 GMT');
    at += 60_000;
    clock.observe('Sat, 14 Nov 2026 15:20:00 GMT');

    expect(clock.now().toISOString()).toBe('2026-11-14T15:20:00.000Z');
  });

  it('says how far the server is ahead of the device', () => {
    const clock = createServerClock(() => device);

    clock.observe('Sat, 14 Nov 2026 15:10:02 GMT');

    expect(clock.offset()).toBe(2_000);
  });

  it.each([null, '', 'not a date'])('keeps the last offset when the header is %j', (header) => {
    const clock = createServerClock(() => device);

    clock.observe('Sat, 14 Nov 2026 15:00:00 GMT');
    clock.observe(header);

    expect(clock.now().toISOString()).toBe('2026-11-14T15:00:00.000Z');
  });

  it('keeps the highest reading of the last half minute: a header is cut to its second and read late', () => {
    let at = device;
    const clock = createServerClock(() => at);

    clock.observe('Sat, 14 Nov 2026 15:10:02 GMT');
    at += 1_800;
    clock.observe('Sat, 14 Nov 2026 15:10:02 GMT');

    expect(clock.offset()).toBe(2_000);
    at += READINGS_KEPT_MS;
    clock.observe('Sat, 14 Nov 2026 15:10:32 GMT');

    expect(clock.offset()).toBe(200);
  });

  it('follows a device clock set back, dropping readings from its future', () => {
    let at = device;
    const clock = createServerClock(() => at);

    clock.observe('Sat, 14 Nov 2026 15:10:00 GMT');
    at -= 60_000;
    clock.observe('Sat, 14 Nov 2026 15:10:00 GMT');

    expect(clock.offset()).toBe(60_000);
  });

  it('follows at once a clock set by more than ten seconds, as a device set forward by hand', () => {
    let at = device;
    const clock = createServerClock(() => at);

    clock.observe('Sat, 14 Nov 2026 15:10:00 GMT');
    at += 1_000;
    clock.observe('Sat, 14 Nov 2026 15:00:01 GMT');

    expect(clock.offset()).toBe(-600_000);
  });
});
