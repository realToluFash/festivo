import { useNavigation } from 'expo-router';
import { useEffect } from 'react';

interface Stack {
  getParent: () => Stack | undefined;
  setOptions: (options: { gestureEnabled: boolean }) => void;
}

/** From iOS 26 any swipe to the right may be the page’s Back, and ends the touch for JavaScript as it begins: the calendar’s swipe to the last month would go unseen, and one beside it would take the form away. */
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
