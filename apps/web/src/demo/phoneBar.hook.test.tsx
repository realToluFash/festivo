import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useBarSteps } from './phoneBar.ts';

/** The name's room grows by what each step frees: Assistant's word 76, Menu's word 42, the mark 27 (15 and a 12 px gap). */
let bare = 0;

function width(element: HTMLElement, key: 'offsetWidth' | 'offsetHeight' | 'clientWidth'): number {
  const steps = Number(document.querySelector('[data-steps]')?.getAttribute('data-steps'));
  const assisted = document.querySelector('.ap-button') != null;
  const name =
    bare + (steps >= 1 && assisted ? 76 : 0) + (steps >= 2 ? 42 : 0) + (steps >= 3 ? 27 : 0);
  const sizes: Record<string, Partial<Record<typeof key, number>>> = {
    'sw-opener-name': { clientWidth: name },
    'ap-button': { offsetWidth: steps >= 1 ? 44 : 120, offsetHeight: 44 },
    'dp-menu': { offsetWidth: steps >= 2 ? 44 : 86, offsetHeight: 44 },
  };

  return sizes[element.classList[0] ?? '']?.[key] ?? 0;
}

function Bar({ assisted }: { assisted: boolean }) {
  const menu = useRef<HTMLButtonElement>(null);
  const steps = useBarSteps(menu, true, 'guests');

  return (
    <div className="today-side" data-steps={steps}>
      <div className="sw">
        <button type="button" className="sw-opener">
          <span className="sw-opener-name">Ire Events</span>
          <svg aria-hidden="true" />
        </button>
      </div>
      <button ref={menu} type="button" className="dp-menu">
        <span className="dp-menu-word">Menu</span>
      </button>
      {assisted && (
        <button type="button" className="ap-button">
          <span className="ap-button-word">Assistant</span>
        </button>
      )}
    </div>
  );
}

let observed: (() => void)[] = [];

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

/** The window resizing, as a ResizeObserver reports it. */
function resize(): void {
  act(() => {
    for (const each of observed) each();
  });
}

const shown = (): string | null | undefined =>
  document.querySelector('[data-steps]')?.getAttribute('data-steps');

function sweep(assisted: boolean, widths: readonly number[]): string[] {
  mockWidths();
  bare = 200;
  render(<Bar assisted={assisted} />);

  return widths.map((at) => {
    bare = at;
    resize();

    return shown() ?? '';
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useBarSteps over the demo’s bar (sc-171004)', () => {
  // jsdom has no canvas, so "Ire Events" is estimated at 7 px a character: 70 whole, 49 as "Ire Ev…".
  it('takes the steps in order as the bar narrows, and gives them back in reverse as it widens', () => {
    expect(sweep(true, [200, 40, -20, -50, -80, -50, -20, 40, 200])).toEqual([
      '0',
      '1',
      '2',
      '3',
      '3',
      '3',
      '2',
      '1',
      '0',
    ]);
  });

  it('with no Assistant starts at Menu’s word, and gives back down to that start and no further', () => {
    expect(sweep(false, [200, 40, 10, -40, 10, 40, 200])).toEqual([
      '1',
      '2',
      '3',
      '3',
      '3',
      '2',
      '1',
    ]);
  });
});
