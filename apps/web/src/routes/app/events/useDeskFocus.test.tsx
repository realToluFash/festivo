import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { useDeskFocus } from './useDeskFocus.ts';

function Page({ covered }: { covered: boolean }) {
  const { root, focus } = useDeskFocus<HTMLDivElement>();

  return (
    <>
      <button type="button" onClick={() => focus('send')}>
        Back to the message
      </button>
      <div ref={root} inert={covered}>
        <div hidden>
          <button type="button" data-focus="send">
            Send from a parked draft
          </button>
        </div>
        <button type="button" data-focus="send">
          Send
        </button>
      </div>
    </>
  );
}

function LoadingPane({ ready }: { ready: Promise<void> }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void ready.then(() => setLoaded(true));
  }, [ready]);

  return loaded ? (
    <h2 tabIndex={-1} data-focus="heading">
      Update 4
    </h2>
  ) : (
    <p>Loading</p>
  );
}

function Desk({
  ready,
  onlyIfBodyFocused = false,
}: {
  ready: Promise<void>;
  onlyIfBodyFocused?: boolean;
}) {
  const { root, focus } = useDeskFocus<HTMLDivElement>();

  return (
    <div ref={root}>
      <button type="button" onClick={() => focus('heading', { onlyIfBodyFocused })}>
        Update 4
      </button>
      <LoadingPane ready={ready} />
    </div>
  );
}

afterEach(cleanup);

describe('useDeskFocus (sc-3937)', () => {
  it('focuses the active composer when a parked draft has the same focus key', () => {
    render(<Page covered={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Back to the message' }));

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send' }));
  });

  it('waits while the page is inert under a closing dialog, and lands once it is not', () => {
    const { rerender } = render(<Page covered />);
    const send = screen.getByRole('button', { name: 'Send', hidden: true });

    fireEvent.click(screen.getByRole('button', { name: 'Back to the message' }));
    expect(document.activeElement).not.toBe(send);

    rerender(<Page covered={false} />);
    expect(document.activeElement).toBe(send);
  });

  it('lands on a heading a pane renders by itself once its message loads (sc-131250)', async () => {
    let load = () => {};
    const ready = new Promise<void>((resolve) => {
      load = resolve;
    });
    render(<Desk ready={ready} />);

    fireEvent.click(screen.getByRole('button', { name: 'Update 4' }));
    await act(async () => {
      load();
      await ready;
    });

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Update 4' }));
  });

  it.each([false, true])(
    'restores deferred focus only while the body holds it (%s)',
    async (moved) => {
      let load = () => {};
      const ready = new Promise<void>((resolve) => {
        load = resolve;
      });
      render(<Desk ready={ready} onlyIfBodyFocused />);

      const button = screen.getByRole('button', { name: 'Update 4' });
      fireEvent.click(button);
      if (moved) button.focus();

      await act(async () => {
        load();
        await ready;
      });

      const heading = screen.getByRole('heading', { name: 'Update 4' });
      expect(document.activeElement).toBe(moved ? button : heading);
    },
  );
});
