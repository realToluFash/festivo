import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** iOS Reduce Motion or Android Remove animations, followed as the person changes it. */
export function useReducedMotion(): boolean {
  return useReducedMotionSetting() ?? false;
}

export function useReducedMotionSetting(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', (now) => {
      changed = true;
      setReduced(now);
    });

    const settle = (now: boolean) => {
      if (live && !changed) setReduced(now);
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(settle, () => settle(true));

    return () => {
      live = false;
      listener.remove();
    };
  }, []);

  return reduced;
}
