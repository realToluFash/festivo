import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { guestBoard } from '../../../src/demo/guestApp/GuestAppBoards.ts';
import { START } from '../../../src/demo/guestApp/guestAppModel.ts';
import { change } from '../../../src/demo/guestApp/guestAppStore.ts';
import { go, swap } from '../../../src/demo/guestApp/guestNav.ts';

export default function GuestAppDemo() {
  const { board } = useLocalSearchParams<{ board?: string }>();

  useEffect(() => {
    const found = guestBoard(Number(board ?? 0));
    change(() => found?.state ?? START);
    const [first, ...rest] = found?.path ?? [];
    swap(...(first ?? (['list'] as const)));
    rest.forEach((step) => go(...step));
  }, [board]);

  return null;
}
