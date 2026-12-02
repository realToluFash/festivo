import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
});
