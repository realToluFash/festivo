// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { Pressable } from './pressedRow.tsx';

const drawn = vi.hoisted(() => ({ row: {} as Record<string, (event?: object) => void> }));

vi.mock('react-native', () => ({
  Pressable: (props: Record<string, () => void>) => {
    drawn.row = props;

    return null;
  },
}));

const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });

it('is pressed by a tap or a screen reader, and by no drag that ends inside it', () => {
  const pressed = vi.fn();
  act(() => createRoot(document.createElement('div')).render(<Pressable onPress={pressed} />));
  const touch = (from: object, to: object) => {
    drawn.row.onPressIn?.(from);
    drawn.row.onPress?.(to);
  };
  touch(at(200, 500), at(197, 247));
  touch(at(200, 500), at(200, 530));
  expect(pressed).not.toHaveBeenCalled();
  touch(at(200, 500), at(203, 505));
  drawn.row.onPress?.({ nativeEvent: {} });
  expect(pressed).toHaveBeenCalledTimes(2);
});
