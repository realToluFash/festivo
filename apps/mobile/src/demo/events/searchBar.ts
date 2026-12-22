import type { CoverLayout } from '../../components/TodayCover.tsx';

/** sc-201410: whether the bottom navigation is hidden while Search has the on-screen keyboard: on an Android phone in portrait only. `screen` is the whole screen, as the window shrinks above the keyboard and can then be wider than it is tall. */
export function barAwayForSearch(
  os: string,
  layout: CoverLayout,
  screen: { width: number; height: number },
  searchKeysUp: boolean,
): boolean {
  return searchKeysUp && os === 'android' && layout === 'phone' && screen.height > screen.width;
}
