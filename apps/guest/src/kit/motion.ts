import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const watch = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);

    return () => watch.remove();
  }, []);

  return reduced;
}
