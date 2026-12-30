import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type SayArrival, trayArrivals } from './trayArrivals.ts';

const SETTLE_MS = 1000;
const GRILL = 'grill';
const COLD = 'cold';

type Tray = { id: string };
const trays = (...ids: string[]): Tray[] => ids.map((id) => ({ id }));

describe('trayArrivals', () => {
  let said: string[];
  const say: SayArrival<Tray> = (tray, done) => {
    const timer = setTimeout(() => {
      done();
      said.push(tray.id);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  };

  beforeEach(() => {
    said = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('says a tray becoming here once when the view changes again before its line is due', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays(), say);
    arrivals.show(GRILL, trays('t4'), say);
    for (let mark = 0; mark < 4; mark += 1) {
      vi.advanceTimersByTime(200);
      arrivals.show(GRILL, trays('t4'), say);
    }
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual(['t4']);
  });

  it('says a tray becoming here once when it leaves before its line is due', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays(), say);
    arrivals.show(GRILL, trays('t4'), say);
    vi.advanceTimersByTime(200);
    arrivals.show(GRILL, trays(), say);
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual(['t4']);
  });

  it('says two trays becoming here at once each once, the one that arrived first first', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays(), say);
    arrivals.show(GRILL, trays('t2', 't7'), say);
    arrivals.show(GRILL, trays('t2', 't7'), say);
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual(['t2', 't7']);
  });

  it('says trays becoming here 0.2 s apart each once, in arrival order', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays(), say);
    arrivals.show(GRILL, trays('t2'), say);
    vi.advanceTimersByTime(200);
    arrivals.show(GRILL, trays('t2', 't7'), say);
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual(['t2', 't7']);
  });

  it('says nothing for trays already here when the station opens or another is shown', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays('t1', 't2'), say);
    arrivals.show(COLD, trays('t3'), say);
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual([]);
  });

  it('says nothing for trays already here after a pick, and takes back a line not yet said', () => {
    const arrivals = trayArrivals<Tray>();
    arrivals.show(GRILL, trays(), say);
    arrivals.show(GRILL, trays('t4'), say);
    arrivals.forget();
    arrivals.show(GRILL, trays('t4', 't5'), say);
    vi.advanceTimersByTime(SETTLE_MS * 3);

    expect(said).toEqual([]);
  });
});
