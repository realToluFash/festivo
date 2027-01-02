import { useEffect } from 'react';

type Follower = (held: boolean) => void;

const followers = new Set<Follower>();
let holds = 0;

function change(by: 1 | -1): void {
  const was = holds > 0;
  holds += by;
  if (was !== holds > 0) followers.forEach((follower) => follower(holds > 0));
}

/** Says at once whether the page's swipe back is held, and again as that changes. */
export function followSwipeBack(follower: Follower): () => void {
  followers.add(follower);
  follower(holds > 0);

  return () => void followers.delete(follower);
}

/** From iOS 26 any swipe to the right may be the page's Back, and ends the touch for JavaScript as it begins: a calendar's swipe to the last month would go unseen, and one beside it would take the page away (sc-221460). */
export function useNoSwipeBack(): void {
  useEffect(() => {
    change(1);

    return () => change(-1);
  }, []);
}
