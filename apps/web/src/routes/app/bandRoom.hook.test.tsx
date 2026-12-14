import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrgPill } from '../../components/OrgPill.tsx';
import { useBandTight } from './bandRoom.ts';

const WIDTHS: Record<
  string,
  Partial<Record<'offsetWidth' | 'offsetHeight' | 'clientWidth', number>>
> = {
  'org-switcher': { offsetWidth: 120 },
  'sw-opener-name': { clientWidth: 45 },
  'ap-button': { offsetWidth: 120, offsetHeight: 44 },
  'ap-button-word': { offsetWidth: 70 },
};

function stubWidth(key: 'offsetWidth' | 'offsetHeight' | 'clientWidth'): void {
  vi.spyOn(HTMLElement.prototype, key, 'get').mockImplementation(function (this: HTMLElement) {
    return WIDTHS[this.classList[0] ?? '']?.[key] ?? 0;
  });
}

function Bar({ name }: { name: string }) {
  const sidebar = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const tight = useBandTight(sidebar, band, name);

  return (
    <>
      <div ref={sidebar}>
        <div className="today-side">
          <div className="org-switcher">
            <OrgPill id="org-1" name={name} label={name} open={false} onClick={() => {}} />
          </div>
        </div>
      </div>
      <div ref={band} data-tight={tight}>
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

describe('useBandTight over the switcher’s pill (sc-169519)', () => {
  it('drops the word when the organisation is renamed to one whose six characters no longer fit', () => {
    for (const key of ['offsetWidth', 'offsetHeight', 'clientWidth'] as const) stubWidth(key);

    const { container, rerender } = render(<Bar name="Ire" />);
    const band = () => container.querySelector('[data-tight]')?.getAttribute('data-tight');

    expect(band()).toBe('false');

    rerender(<Bar name="Celebrations by Adaeze Okonkwo Events" />);

    expect(band()).toBe('true');
  });
});
