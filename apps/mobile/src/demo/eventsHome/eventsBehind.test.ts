import { describe, expect, it, vi } from 'vitest';

import { eventsBehind, pagesToEvents } from './eventsBehind.ts';

const routes = (...names: string[]) => names.map((name) => ({ name }));

describe('how far back the Events list is', () => {
  it('counts the pages over it, from the nearest one', () => {
    expect(pagesToEvents(routes('index', 'events/index'))).toBe(0);
    expect(pagesToEvents(routes('events/index', 'overview-stages', 'guest-list'))).toBe(2);
    expect(pagesToEvents(routes('events/index', 'today', 'events/index', 'overview-stages'))).toBe(
      1,
    );
  });

  it('is nowhere where it is not behind, or where the overview’s own list is nearer', () => {
    expect(pagesToEvents(routes('index', 'overview-stages'))).toBeNull();
    expect(
      pagesToEvents(routes('events/index', 'overview-stages-events', 'overview-stages')),
    ).toBeNull();
  });
});

describe('going back to it', () => {
  it('goes only while a list is kept, and through the last one kept', () => {
    expect(eventsBehind.goBack()).toBe(false);
    const [first, second] = [vi.fn(() => true), vi.fn(() => true)];
    const letFirstGo = eventsBehind.keep(first);
    const letSecondGo = eventsBehind.keep(second);

    letFirstGo();
    expect(eventsBehind.goBack()).toBe(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();

    letSecondGo();
    expect(eventsBehind.goBack()).toBe(false);
  });
});
