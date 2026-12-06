import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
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
        <button type="button" data-focus="send">
          Send
        </button>
      </div>
    </>
  );
}

let load: (() => void) | null = null;

function LoadingPane() {
  const [loaded, setLoaded] = useState(false);
  load = () => setLoaded(true);

  return loaded ? (
    <h2 tabIndex={-1} data-focus="heading">
      Update 4
    </h2>
  ) : (
    <p>Loading</p>
  );
}

function Desk() {
  const { root, focus } = useDeskFocus<HTMLDivElement>();

  return (
    <div ref={root}>
      <button type="button" onClick={() => focus('heading')}>
        Update 4
      </button>
      <LoadingPane />
    </div>
  );
}

afterEach(cleanup);

describe('useDeskFocus (sc-3937)', () => {
  it('waits while the page is inert under a closing dialog, and lands once it is not', () => {
    const { rerender } = render(<Page covered />);
    const send = screen.getByRole('button', { name: 'Send', hidden: true });

    fireEvent.click(screen.getByRole('button', { name: 'Back to the message' }));
    expect(document.activeElement).not.toBe(send);

    rerender(<Page covered={false} />);
    expect(document.activeElement).toBe(send);
  });

  it('lands on a heading a pane renders by itself once its message loads (sc-131250)', async () => {
    render(<Desk />);

    fireEvent.click(screen.getByRole('button', { name: 'Update 4' }));
    await act(async () => load?.());

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Update 4' }));
  });
});
