import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrgPill } from '../../components/OrgPill.tsx';
import { useBandSteps } from './bandRoom.ts';

/** The name's room grows by what each step frees: Assistant's word 76, Menu's word 42, the mark 27 (15 and a 12 px gap). */
let bare = 0;
let word = 76;

function width(element: HTMLElement, key: 'offsetWidth' | 'offsetHeight' | 'clientWidth'): number {
  const steps = Number(document.querySelector('[data-steps]')?.getAttribute('data-steps'));
  const tight = steps >= 1;
  const menuIcon = steps >= 2;
  const assistantWord = tight && document.querySelector('.ap-button') != null ? word : 0;
  const name = bare + assistantWord + (menuIcon ? 42 : 0) + (steps >= 3 ? 27 : 0);
  const sizes: Record<string, Partial<Record<typeof key, number>>> = {
    'org-switcher': { offsetWidth: name + 60 },
    'sw-opener-name': { clientWidth: name },
    'ap-button': { offsetWidth: tight ? 44 : 44 + word, offsetHeight: 44 },
    'shell-menu-button': { offsetWidth: menuIcon ? 44 : 86, offsetHeight: 44 },
  };

  // A browser rounds these, and on a scaled screen the widths under them are fractions.
  return Math.round(sizes[element.classList[0] ?? '']?.[key] ?? 0);
}

function Bar({ name, assistant = true }: { name: string; assistant?: boolean }) {
  const sidebar = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const shown = useBandSteps(sidebar, band, name);

  return (
    <>
      <div ref={sidebar}>
        <div className="today-side">
          <button type="button" className="shell-menu-button">
            <span className="shell-menu-word">Menu</span>
          </button>
          <div className="org-switcher">
            <OrgPill id="org-1" name={name} label={name} open={false} onClick={() => {}} />
          </div>
        </div>
      </div>
      <div ref={band} data-steps={shown}>
        {assistant && (
          <button type="button" className="ap-button">
            <span className="ap-button-word">Assistant</span>
          </button>
        )}
      </div>
    </>
  );
}

function mockWidths(): void {
  for (const key of ['offsetWidth', 'offsetHeight', 'clientWidth'] as const)
    vi.spyOn(HTMLElement.prototype, key, 'get').mockImplementation(function (this: HTMLElement) {
      return width(this, key);
    });
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 15,
  } as DOMRect);
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ font: '', columnGap: '12px' } as never);
  observed = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observed.push(callback);
      }
      observe(): void {}
      disconnect(): void {}
    },
  );
}

let observed: (() => void)[] = [];

/** The bar resizing, as a ResizeObserver reports it. */
function resize(): void {
  act(() => {
    for (const each of observed) each();
  });
}

const shown = (): string | null | undefined =>
  document.querySelector('[data-steps]')?.getAttribute('data-steps');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  word = 76;
});

describe('useBandSteps over the switcher’s pill (sc-169519)', () => {
  it('takes the steps in order as the bar narrows, and gives them back in reverse as it widens', () => {
    mockWidths();

    const name = 'Ire Events';
    // jsdom has no canvas, so "Ire Ev…" is estimated at 7 px a character: six and "…" need 49.
    bare = 200;
    render(<Bar name={name} />);
    const seen: string[] = [];

    for (const at of [200, 40, -20, -50, -80, -50, -20, 40, 200]) {
      bare = at;
      resize();
      seen.push(shown() ?? '');
    }

    expect(seen).toEqual(['0', '1', '2', '3', '3', '3', '2', '1', '0']);
  });

  it('settles where rounded fractional widths read the put-back 1 px roomier than the take', () => {
    mockWidths();
    word = 76.4;
    bare = 69.2;

    render(<Bar name="Ire Events" />);
    expect(shown()).toBe('1');
    resize();
    expect(shown()).toBe('1');
  });

  it('takes Menu’s word and then the mark when the bar has no Assistant', () => {
    mockWidths();
    bare = 100;
    render(<Bar name="Ire Events" assistant={false} />);
    const seen: string[] = [];

    for (const at of [100, 60, 5, 5, 60, 100]) {
      bare = at;
      resize();
      seen.push(shown() ?? '');
    }

    expect(seen).toEqual(['1', '2', '3', '3', '2', '1']);
  });

  it('measures again when Assistant is added or removed from the same bar', async () => {
    mockWidths();
    bare = 60;
    const { rerender } = render(<Bar name="Ire Events" assistant={false} />);
    expect(shown()).toBe('2');

    await act(async () => rerender(<Bar name="Ire Events" />));
    expect(shown()).toBe('1');

    await act(async () => rerender(<Bar name="Ire Events" assistant={false} />));
    expect(shown()).toBe('2');
  });

  it('gives a step back once the fonts arrive and its word is narrower', async () => {
    mockWidths();
    let arrive = (): void => {};
    const ready = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(ready as Promise<never>);

    // 135 px between Assistant's word and the name; "Ire Events" needs 70 whole.
    word = 90;
    bare = 45;
    render(<Bar name="Ire Events" />);
    expect(shown()).toBe('1');

    word = 60;
    bare = 75;
    await act(async () => {
      arrive();
      await ready;
    });
    expect(shown()).toBe('0');
    // Measured again on its own, the narrower word stays.
    resize();
    expect(shown()).toBe('0');
  });

  it('gives a step back once its face loads, after the fonts were already ready', async () => {
    mockWidths();
    let arrive = (): void => {};
    const face = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const fonts = document.fonts as unknown as { load?: (font: string) => Promise<void> };
    fonts.load = vi.fn(() => face);

    word = 90;
    bare = 45;
    render(<Bar name="Ire Events" />);
    await act(async () => {
      await document.fonts.ready;
    });
    expect(shown()).toBe('1');

    word = 60;
    bare = 75;
    await act(async () => {
      arrive();
      await face;
    });
    expect(shown()).toBe('0');
    delete fonts.load;
  });
});
