import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';

import { guestBoard } from '../../src/state/boards.ts';
import { START } from '../../src/state/model.ts';
import { change } from '../../src/state/store.ts';

export default function BoardRoute() {
  const { board } = useLocalSearchParams<{ board?: string }>();
  const navigation = useNavigation();

  useEffect(() => {
    const found = guestBoard(Number(board ?? 0));
    change(() => found?.state ?? START);
    const path = found?.path ?? [['list'] as const];
    // One step for the whole path: screens pushed one after another here left iOS showing a page the router had left.
    navigation.reset({
      ...navigation.getState(),
      index: path.length - 1,
      routes: path.map(([screen, params]) => ({ name: '[screen]', params: { ...params, screen } })),
    } as never);
  }, [board, navigation]);

  return null;
}
