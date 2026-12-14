import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrgPill } from '../../components/OrgPill.tsx';
import { useBandSteps } from './bandRoom.ts';

/** The name's room grows by what each step frees: Assistant's word 76, Menu's word 42, the mark 27 (15 and a 12 px gap). */
let bare = 0;

function width(element: HTMLElement, key: 'offsetWidth' | 'offsetHeight' | 'clientWidth'): number {
  const steps = Number(document.querySelector('[data-steps]')?.getAttribute('data-steps'));
  const tight = steps >= 1;
  const menuIcon = steps >= 2;
  const name = bare + (tight ? 76 : 0) + (menuIcon ? 42 : 0) + (steps >= 3 ? 27 : 0);
  const sizes: Record<string, Partial<Record<typeof key, number>>> = {
    'org-switcher': { offsetWidth: name + 60 },
    'sw-opener-name': { clientWidth: name },
    'ap-button': { offsetWidth: tight ? 44 : 120, offsetHeight: 44 },
    'shell-menu-button': { offsetWidth: menuIcon ? 44 : 86 },
  };

  return sizes[element.classList[0] ?? '']?.[key] ?? 0;
}

function Bar({ name, at }: { name: string; at: number }) {
  const sidebar = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const shown = useBandSteps(sidebar, band, `${name} ${at}`);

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
        <button type="button" className="ap-button">
          <span className="ap-button-word">Assistant</span>
        </button>
      </div>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useBandSteps over the switcher’s pill (sc-169519)', () => {
  it('takes the steps in order as the bar narrows, and gives them back in reverse as it widens', () => {
    for (const key of ['offsetWidth', 'offsetHeight', 'clientWidth'] as const)
      vi.spyOn(HTMLElement.prototype, key, 'get').mockImplementation(function (this: HTMLElement) {
        return width(this, key);
      });
    vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 15,
    } as DOMRect);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ font: '', columnGap: '12px' } as never);

    const name = 'Ire Events';
    const shown = (): string | null | undefined =>
      document.querySelector('[data-steps]')?.getAttribute('data-steps');
    // jsdom has no canvas, so "Ire Ev…" is estimated at 7 px a character: six and "…" need 49.
    const { rerender } = render(<Bar name={name} at={(bare = 200)} />);
    const seen: string[] = [];

    for (const at of [200, 40, -20, -50, -80, -50, -20, 40, 200]) {
      bare = at;
      rerender(<Bar name={name} at={at} />);
      seen.push(shown() ?? '');
    }

    expect(seen).toEqual(['0', '1', '2', '3', '3', '3', '2', '1', '0']);
  });
});
