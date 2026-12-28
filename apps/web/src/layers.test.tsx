import { act, render, renderHook, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LayersContext,
  focusWhenFree,
  useDeskDialog,
  useDeskLayers,
  useHandOver,
} from './layers.ts';

function Ask() {
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useDeskDialog(box, keep, () => {});

  return (
    <div ref={box} role="alertdialog" tabIndex={-1}>
      <button ref={keep} type="button">
        Keep
      </button>
    </div>
  );
}

function Page({ asking }: { asking: boolean }) {
  return (
    <main className="desk-main">
      <h1 tabIndex={-1}>Seating</h1>
      <svg>
        <g role="button" tabIndex={0} aria-label="Table 1" />
      </svg>
      {asking && <Ask />}
    </main>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('useDeskDialog', () => {
  it('gives focus back to an SVG opener once the dialog closes', async () => {
    const page = render(<Page asking={false} />);
    const item = page.getByRole('button', { name: 'Table 1' });
    item.focus();

    page.rerender(<Page asking />);
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Keep' }));

    act(() => page.rerender(<Page asking={false} />));
    await waitFor(() => expect(document.activeElement).toBe(item));
  });
});

function Replaced({ step }: { step: 'none' | 'checking' | 'asking' }) {
  return (
    <main className="desk-main">
      <h1>Members</h1>
      <button type="button">Remove</button>
      {step === 'checking' && <Ask key="checking" />}
      {step === 'asking' && <Ask key="asking" />}
    </main>
  );
}

describe('useDeskDialog, replaced', () => {
  it('gives focus back to the first dialog’s opener when a second took its place', async () => {
    const page = render(<Replaced step="none" />);
    const remove = page.getByRole('button', { name: 'Remove' });
    remove.focus();

    act(() => page.rerender(<Replaced step="checking" />));
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Keep' }));
    act(() => page.rerender(<Replaced step="asking" />));
    await act(() => new Promise((done) => window.setTimeout(done, 0)));
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Keep' }));

    act(() => page.rerender(<Replaced step="none" />));
    await waitFor(() => expect(document.activeElement).toBe(remove));
  });
});

function Details({ asking }: { asking: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const none = useRef<HTMLElement>(null);
  const covered = useDeskDialog(box, none, () => {});

  return (
    <>
      <div ref={box} role="dialog" aria-label="Details" tabIndex={-1} inert={covered}>
        <button type="button">Cancel</button>
      </div>
      {asking && <Ask />}
    </>
  );
}

function Stacked({ asking }: { asking: boolean }) {
  const { layers } = useDeskLayers();

  return (
    <LayersContext.Provider value={layers}>
      <main className="desk-main">
        <h1 tabIndex={-1}>Settings</h1>
        <Details asking={asking} />
      </main>
    </LayersContext.Provider>
  );
}

describe('useDeskDialog, stacked', () => {
  it('gives focus back to the opener inside the dialog underneath, not to that dialog', async () => {
    const page = render(<Stacked asking={false} />);
    const cancel = page.getByRole('button', { name: 'Cancel' });
    cancel.focus();

    act(() => page.rerender(<Stacked asking />));
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Keep' }));

    act(() => page.rerender(<Stacked asking={false} />));
    await waitFor(() => expect(document.activeElement).toBe(cancel));
  });
});

describe('focusWhenFree', () => {
  it('waits for the closing layer to lift the page’s inert before it focuses', async () => {
    // jsdom focuses inside an `[inert]` subtree; a browser does not.
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.closest('[inert]') == null) focus.call(this, options);
    });
    const page = render(<Page asking={false} />);
    const main = page.container.querySelector('main') as HTMLElement;
    const heading = page.getByRole('heading', { name: 'Seating' });
    main.setAttribute('inert', '');

    focusWhenFree(() => heading);
    await new Promise((done) => window.setTimeout(done, 0));
    await new Promise((done) => window.requestAnimationFrame(done));
    expect(document.activeElement).toBe(document.body);

    main.removeAttribute('inert');
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});

/** Deleted rather than stubbed as undefined, so a bare read throws as it does after a teardown. */
function withoutDocument(run: () => void): void {
  const held = Object.getOwnPropertyDescriptor(globalThis, 'document');
  if (held == null) throw new Error('no document to remove');
  Reflect.deleteProperty(globalThis, 'document');
  try {
    run();
  } finally {
    Object.defineProperty(globalThis, 'document', held);
  }
}

describe('a page torn down before its focus timers fire (sc-214928)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const title = (): HTMLElement | null => document.querySelector('h1');

  function closeDialog() {
    const page = render(<Page asking={false} />);
    page.getByRole('button', { name: 'Table 1' }).focus();
    act(() => page.rerender(<Page asking />));
    act(() => page.rerender(<Page asking={false} />));

    return page;
  }

  it('leaves a closed dialog’s timer nothing to do', () => {
    closeDialog();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    withoutDocument(() => {
      expect(() => vi.runAllTimers()).not.toThrow();
    });
  });

  it('leaves the frame that timer asked for nothing to do', () => {
    const page = closeDialog();
    page.container.querySelector('main')?.setAttribute('inert', '');
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    withoutDocument(() => {
      expect(() => vi.runAllTimers()).not.toThrow();
    });
  });

  it('leaves focusWhenFree’s timer nothing to do', () => {
    render(<Page asking={false} />);
    focusWhenFree(title);

    withoutDocument(() => {
      expect(() => vi.runAllTimers()).not.toThrow();
    });
  });

  it('leaves useHandOver’s timer nothing to do', () => {
    render(<Page asking={false} />);
    const { result } = renderHook(() => useHandOver());
    result.current(title);

    withoutDocument(() => {
      expect(() => vi.runAllTimers()).not.toThrow();
    });
  });
});
