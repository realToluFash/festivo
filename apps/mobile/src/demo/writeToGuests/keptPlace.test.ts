import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../layerHooks.ts', () => ({ TURNED_MS: 600 }));

const { keptPlace } = await import('./keptPlace.ts');

describe('the list behind a name that is cancelled', () => {
  const scrollTo = vi.fn();
  let place: ReturnType<typeof keptPlace>;

  beforeEach(() => {
    vi.useFakeTimers();
    scrollTo.mockClear();
    place = keptPlace();
    place.keep(120);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is left alone while the form is open', () => {
    place.laidOut();
    vi.advanceTimersByTime(1000);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('goes back at each layout and once more as it settles, then no more', () => {
    place.goBack(scrollTo);
    place.laidOut();
    expect(scrollTo).toHaveBeenLastCalledWith(120);
    vi.advanceTimersByTime(600);
    expect(scrollTo).toHaveBeenCalledTimes(2);

    place.laidOut();
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('stays under a finger that comes first', () => {
    place.goBack(scrollTo);
    place.touched();
    place.laidOut();
    vi.advanceTimersByTime(600);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('keeps the first place when the form opens again on the way back', () => {
    place.goBack(scrollTo);
    place.keep(900);
    vi.advanceTimersByTime(600);
    expect(scrollTo).not.toHaveBeenCalled();

    place.goBack(scrollTo);
    place.laidOut();
    expect(scrollTo).toHaveBeenLastCalledWith(120);
  });
});
