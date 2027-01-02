import { useEffect, useRef } from 'react';

let leaving: (() => void) | null = null;

/** Called before a recovery link leaves the page, from the shell's banner or the refusal (sc-222725). */
export function recoveryFollowed(): void {
  leaving?.();
}

/** What the page on screen does as a recovery link is followed: keep what is typed, and let the link go. */
export function useRecoveryFollowed(onFollowed: () => void): void {
  const latest = useRef(onFollowed);

  useEffect(() => {
    latest.current = onFollowed;
  });

  useEffect(() => {
    const mine = () => latest.current();
    leaving = mine;

    return () => {
      if (leaving === mine) leaving = null;
    };
  }, []);
}
