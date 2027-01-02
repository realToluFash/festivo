import type { ComponentProps } from 'react';

import { useSystemBack } from '../../components/useSystemBack.ts';
import type { WriteFrame } from './WriteFrame.tsx';

/** Android's Back as the frame hears it, for a page drawn without its frame: the page has no listener of its own. */
export function useFrameBack({
  closesFirst,
  backToList,
  closes,
}: Pick<ComponentProps<typeof WriteFrame>, 'closesFirst' | 'backToList' | 'closes'>): void {
  const back = closesFirst ?? backToList ?? closes;
  useSystemBack(back != null, () => back?.());
}
