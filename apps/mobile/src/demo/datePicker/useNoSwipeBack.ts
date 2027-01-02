import { useNavigation } from 'expo-router';
import { useEffect } from 'react';

interface Stack {
  getParent: () => Stack | undefined;
  setOptions: (options: { gestureEnabled: boolean }) => void;
}

/** The demos’ pages have no AppFrame to follow the app’s own hold (swipeBackHold.ts). */
export function useNoSwipeBack(): void {
  const page = useNavigation<Stack>();

  useEffect(() => {
    const stacks: Stack[] = [];
    for (let at: Stack | undefined = page; at != null; at = at.getParent()) stacks.push(at);
    const swipes = (gestureEnabled: boolean) => {
      for (const stack of stacks) stack.setOptions({ gestureEnabled });
    };
    swipes(false);

    return () => swipes(true);
  }, [page]);
}
