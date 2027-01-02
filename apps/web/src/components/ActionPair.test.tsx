import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ActionPair } from './ActionPair.tsx';

function aWindowThatTurns() {
  let phone = false;
  const listeners = new Set<() => void>();
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        get matches() {
          return phone;
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      }) as never,
  );

  return (narrow: boolean) => {
    phone = narrow;
    act(() => listeners.forEach((listener) => listener()));
  };
}

function aPair() {
  render(
    <>
      <ActionPair
        className="dialog-actions"
        dismiss={<button type="button">Keep it</button>}
        confirm={<button type="button">Remove it</button>}
      />
      <button type="button">Elsewhere</button>
    </>,
  );
}

const order = () =>
  [...screen.getByRole('button', { name: 'Keep it' }).parentElement!.children].map(
    (button) => button.textContent,
  );

describe('a pair of actions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('takes a class beside its own', () => {
    aWindowThatTurns();
    aPair();

    expect(screen.getByRole('button', { name: 'Keep it' }).parentElement!.className).toBe(
      'actions actions-pair dialog-actions',
    );
  });

  it('gives focus back to its button when a turn moves it and the browser drops it', () => {
    const turn = aWindowThatTurns();
    aPair();
    const keep = screen.getByRole('button', { name: 'Keep it' });

    keep.focus();
    keep.blur();
    turn(true);

    expect(order()).toEqual(['Remove it', 'Keep it']);
    expect(document.activeElement).toBe(keep);
  });

  it('leaves focus where it went once it has left the pair', () => {
    const turn = aWindowThatTurns();
    aPair();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });

    screen.getByRole('button', { name: 'Keep it' }).focus();
    elsewhere.focus();
    turn(true);

    expect(document.activeElement).toBe(elsewhere);
  });

  it('keeps a third choice between the two in a row and stacked', () => {
    const turn = aWindowThatTurns();
    render(
      <ActionPair
        dismiss={<button type="button">Cancel</button>}
        between={<button type="button">Send a new code</button>}
        confirm={<button type="button">Continue</button>}
      />,
    );
    const seen = () =>
      [...screen.getByRole('button', { name: 'Cancel' }).parentElement!.children].map(
        (button) => button.textContent,
      );

    expect(seen()).toEqual(['Cancel', 'Send a new code', 'Continue']);

    turn(true);

    expect(seen()).toEqual(['Continue', 'Send a new code', 'Cancel']);
  });

  it('keeps its one row, the way back first, when it does not stack', () => {
    const turn = aWindowThatTurns();
    render(
      <ActionPair
        stacks={false}
        dismiss={<button type="button">Cancel</button>}
        between={<h2>How people sign in</h2>}
        confirm={<button type="button">Save</button>}
      />,
    );
    const pair = screen.getByRole('button', { name: 'Cancel' }).parentElement!;

    turn(true);

    expect([...pair.children].map((child) => child.textContent)).toEqual([
      'Cancel',
      'How people sign in',
      'Save',
    ]);
    expect(pair.classList.contains('is-row')).toBe(true);
  });

  describe('that stacks once a label would wrap', () => {
    function aRow(room: number, widths: Record<string, number>) {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room);
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return { width: widths[this.textContent] ?? 0 } as DOMRect;
      });
      render(
        <ActionPair
          stacks="unfit"
          dismiss={<button type="button">Garder le mensuel</button>}
          confirm={<button type="button">Mettre à jour le moyen de paiement</button>}
        />,
      );

      return screen.getByRole('button', { name: 'Garder le mensuel' }).parentElement!;
    }

    const seen = (pair: HTMLElement) => [...pair.children].map((button) => button.textContent);

    it('keeps one row, the way back first, while both labels fit', () => {
      aWindowThatTurns();
      const pair = aRow(400, {
        'Garder le mensuel': 140,
        'Mettre à jour le moyen de paiement': 250,
      });

      expect(seen(pair)).toEqual(['Garder le mensuel', 'Mettre à jour le moyen de paiement']);
      expect(pair.classList.contains('is-row')).toBe(true);
    });

    it('stacks the verb on top in the markup once they do not, whatever the window', () => {
      aWindowThatTurns();
      const pair = aRow(360, {
        'Garder le mensuel': 140,
        'Mettre à jour le moyen de paiement': 250,
      });

      expect(seen(pair)).toEqual(['Mettre à jour le moyen de paiement', 'Garder le mensuel']);
      expect(pair.classList.contains('is-stacked')).toBe(true);
    });

    it('does not stack for a phone width when both fit', () => {
      const turn = aWindowThatTurns();
      const pair = aRow(400, {
        'Garder le mensuel': 140,
        'Mettre à jour le moyen de paiement': 250,
      });

      turn(true);

      expect(pair.classList.contains('is-row')).toBe(true);
    });

    it.each(['Garder le mensuel', 'Mettre à jour le moyen de paiement'])(
      'keeps focus on %s when a resize stacks the pair and widens it back to one row',
      (name) => {
        aWindowThatTurns();
        const resized: Array<() => void> = [];
        vi.stubGlobal(
          'ResizeObserver',
          class {
            constructor(callback: () => void) {
              resized.push(callback);
            }
            observe() {}
            disconnect() {}
          },
        );
        let room = 1280;
        const pair = aRow(1280, {
          'Garder le mensuel': 140,
          'Mettre à jour le moyen de paiement': 250,
        });
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room);
        const focused = screen.getByRole('button', { name });
        const resize = (to: number) => {
          room = to;
          focused.blur();
          act(() => resized.forEach((callback) => callback()));
        };

        focused.focus();
        resize(320);

        expect(pair.classList.contains('is-stacked')).toBe(true);
        expect(document.activeElement).toBe(focused);

        resize(1280);

        expect(pair.classList.contains('is-row')).toBe(true);
        expect(seen(pair)).toEqual(['Garder le mensuel', 'Mettre à jour le moyen de paiement']);
        expect(document.activeElement).toBe(focused);
      },
    );
  });
});
