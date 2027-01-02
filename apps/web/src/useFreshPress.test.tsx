import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useFreshPress } from './useFreshPress.ts';

function Send({ shown, onSend }: { shown: object | null; onSend: () => void }) {
  const freshPress = useFreshPress(shown);

  return (
    <>
      <button type="button" {...freshPress} onClick={onSend}>
        Send
      </button>
      <button type="button">Change it</button>
    </>
  );
}

const FIRST = { people: 2 };
const SAME_AGAIN = { people: 2 };

function card(shown: object | null) {
  const onSend = vi.fn();
  const page = render(<Send shown={shown} onSend={onSend} />);

  return {
    onSend,
    show: (next: object | null) => page.rerender(<Send shown={next} onSend={onSend} />),
    send: screen.getByRole('button', { name: 'Send' }),
    changeIt: screen.getByRole('button', { name: 'Change it' }),
  };
}

afterEach(cleanup);

describe('a Send that takes only a press begun on the check it shows (sc-224181)', () => {
  it.each([
    ['a wait', null],
    ['an earlier check with the same people', FIRST],
  ])('sends nothing for a press begun on %s, and sends on the next one', (_on, before) => {
    const { onSend, show, send } = card(before);

    fireEvent.pointerDown(send);
    show(null);
    show(SAME_AGAIN);
    fireEvent.pointerUp(send);
    fireEvent.click(send, { detail: 1 });
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.pointerDown(send);
    fireEvent.pointerUp(send);
    fireEvent.click(send, { detail: 1 });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for Space held across a check, though it repeats', () => {
    const { onSend, show, send } = card(null);

    fireEvent.keyDown(send, { key: ' ' });
    show(FIRST);
    fireEvent.keyDown(send, { key: ' ', repeat: true });
    fireEvent.keyUp(send, { key: ' ' });
    fireEvent.click(send);

    expect(onSend).not.toHaveBeenCalled();
  });

  it('stops the click a browser makes of a repeated Enter, wherever its press began', () => {
    const { send } = card(FIRST);

    expect(fireEvent.keyDown(send, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(send, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(send, { key: 'Tab', repeat: true })).toBe(true);
  });

  it.each([
    ['pointer', () => fireEvent.pointerDown, () => fireEvent.pointerUp, 1],
    ['Space', () => fireEvent.keyDown, () => fireEvent.keyUp, 0],
  ] as const)('forgets a %s press lifted off the button', (_how, down, up, detail) => {
    const { onSend, show, send, changeIt } = card(FIRST);

    down()(send, { key: ' ' });
    up()(changeIt, { key: ' ' });
    show(SAME_AGAIN);
    fireEvent.click(send, { detail });

    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a right-click', (send: HTMLElement) => fireEvent.pointerDown(send, { button: 2 })],
    [
      'a touch the browser cancels',
      (send: HTMLElement) => {
        fireEvent.pointerDown(send, { pointerId: 7, pointerType: 'touch' });
        fireEvent.pointerCancel(send, { pointerId: 7, pointerType: 'touch' });
      },
    ],
  ])('forgets %s, whatever count the click that follows reports', (_how, abandon) => {
    const { onSend, show, send } = card(FIRST);

    abandon(send);
    show(null);
    show(SAME_AGAIN);
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.click(send, { detail: 1 });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('takes a screen reader click though a pointer press never clicked, and still holds that press to its check', () => {
    const { onSend, show, send } = card(FIRST);

    fireEvent.pointerDown(send);
    show(SAME_AGAIN);
    fireEvent.click(send, { detail: 0 });
    expect(onSend).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(send);
    fireEvent.click(send, { detail: 1 });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('holds Space to its check though the mouse is pressed while it is down', () => {
    const { onSend, show, send } = card(FIRST);

    fireEvent.keyDown(send, { key: ' ' });
    fireEvent.pointerDown(send);
    show(SAME_AGAIN);
    fireEvent.keyUp(send, { key: ' ' });
    fireEvent.click(send, { detail: 0 });
    fireEvent.pointerUp(send);
    fireEvent.click(send, { detail: 1 });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('holds a press to its check though another pointer is lifted or cancelled elsewhere', () => {
    const { onSend, show, send, changeIt } = card(FIRST);

    fireEvent.pointerDown(send, { pointerId: 1 });
    fireEvent.pointerUp(changeIt, { pointerId: 2 });
    fireEvent.pointerCancel(changeIt, { pointerId: 3 });
    show(SAME_AGAIN);
    fireEvent.pointerUp(send, { pointerId: 1 });
    fireEvent.click(send, { detail: 1 });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('takes a click with no press before it, as a screen reader makes, only while a check stands', () => {
    const { onSend, show, send } = card(null);

    fireEvent.click(send);
    expect(onSend).not.toHaveBeenCalled();

    show(FIRST);
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledTimes(1);
  });
});
