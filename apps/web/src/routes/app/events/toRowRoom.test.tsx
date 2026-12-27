import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { cssRule, stylesheet } from '../../../test-styles.ts';
import { MEASURING, rowIsTight, useToRowTight } from './toRowRoom.ts';

const MESSAGES = stylesheet(import.meta.dirname, 'messages.css');

function Row({ remeasure = '' }: { remeasure?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const tight = useToRowTight(row, remeasure);

  return <div ref={row} data-testid="row" data-tight={tight} />;
}

describe('the To row measured at full width (sc-162660)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is tight only where the row runs past its own edge', () => {
    expect(rowIsTight({ scrollWidth: 338, clientWidth: 338 })).toBe(false);
    expect(rowIsTight({ scrollWidth: 339, clientWidth: 338 })).toBe(true);
  });

  it('measures with the row at full width, then takes the full-width look away', () => {
    const seen: boolean[] = [];

    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(338);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      seen.push(this.classList.contains(MEASURING));

      return 412;
    });

    render(<Row />);
    const row = screen.getByTestId('row');

    expect(seen).toContain(true);
    expect(seen).not.toContain(false);
    expect(row.classList.contains(MEASURING)).toBe(false);
    expect(row.dataset.tight).toBe('true');
  });

  it('brings Assistant’s word back once the row holds it again', () => {
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(412);

    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(338);
    const { rerender } = render(<Row remeasure="pt" />);

    expect(screen.getByTestId('row').dataset.tight).toBe('true');

    scroll.mockReturnValue(330);
    rerender(<Row remeasure="en" />);

    expect(screen.getByTestId('row').dataset.tight).toBe('false');
  });
});

describe('the To row’s give-way styles (sc-162660)', () => {
  it('shrinks Assistant to the sparkle’s square, its word clipped rather than hidden so it is still named Assistant', () => {
    const button = cssRule('.mg-to-row.is-tight:not(.is-measuring) .ap-button', MESSAGES);
    const word = cssRule('.mg-to-row.is-tight:not(.is-measuring) .ap-button-word', MESSAGES);

    expect(button).toContain('width: var(--sizeHit)');
    expect(word).toContain('clip-path: inset(50%)');
    expect(word).not.toContain('display: none');
  });

  it('wraps the pill’s words inside the pill and never cuts them with an ellipsis', () => {
    const chip = cssRule('.mg-to-row .mg-to-chip', MESSAGES);

    expect(chip).toContain('white-space: normal');
    expect(chip).toContain('max-width: 100%');
    expect(chip).toContain('min-height: var(--sizeHit)');
    expect(MESSAGES).not.toMatch(/\.mg-to-chip[^{]*\{[^}]*text-overflow: ellipsis/u);
    expect(cssRule('.mg-to-row > .mg-to-at', MESSAGES)).toContain('min-width: 0');
  });

  it('puts the unavailable line on a line of its own under the row, ending under the bell', () => {
    const line = cssRule('.mg-to-row .ap-button-line', MESSAGES);

    expect(line).toContain('flex-basis: 100%');
    expect(line).toContain('order: 1');
    expect(line).toContain('text-align: end');
  });

  it('measures with the pill on one line and the unavailable line out of the way', () => {
    expect(cssRule('.mg-to-row.is-measuring', MESSAGES)).toContain('flex-wrap: nowrap');
    expect(cssRule('.mg-to-row.is-measuring .mg-to-chip', MESSAGES)).toContain(
      'white-space: nowrap',
    );
    expect(cssRule('.mg-to-row.is-measuring .ap-button-line', MESSAGES)).toContain('display: none');
  });
});

it('keeps the follow-up recipient label on one line (sc-4330)', () => {
  expect(cssRule('.mg-mini-to > span:where(:first-child)', MESSAGES)).toContain('flex-shrink: 0;');
});
