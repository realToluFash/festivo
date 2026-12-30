import { DeviceType, deviceType } from 'expo-device';
import { createContext, useContext } from 'react';

import { useLayout } from '../../layout/useLayout.ts';
import { useTextScale } from './StageMarks.tsx';
import { whosPage } from './overviewStagesFit.ts';

const EDGES = { phone: 16, tabletLandscape: 28, tabletPortrait: 32 } as const;

/** How wide a state draws Who's here on an iPad, as a window another app stands beside; null leaves it the whole window. */
export const Narrowed = createContext<number | null>(null);

export function useWhosWindow() {
  const across = useContext(Narrowed);
  const { kind: whole } = useLayout();
  const textScale = useTextScale();
  const kind = across == null ? whole : 'phone';
  const narrow = kind === 'phone';

  return {
    across,
    kind,
    narrow,
    edge: EDGES[kind],
    page: whosPage({ narrow, tablet: deviceType === DeviceType.TABLET, textScale }),
  };
}
