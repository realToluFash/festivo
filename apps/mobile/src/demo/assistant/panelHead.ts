import { frameWordOf } from '../events/frameWords.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { AA, type FrameIn } from './assistantModel.ts';

export interface PanelHead {
  title: string;
  knows: string;
  close: string;
}

/** The panel's title, Knows line and close in the frame's language, the area named as the sidebar names it (sc-199588). */
export function panelHeadOf(
  frameIn: FrameIn,
  t: (key: string, options: Record<string, string>) => string,
  eventName: string,
  area: AreaKey,
): PanelHead {
  if (frameIn === 'en')
    return { title: AA.assistant, knows: AA.knows(eventName, AREA_WORDS[area]), close: AA.close };

  const word = frameWordOf(frameIn, (key) => t(key, {}));

  return {
    title: t('assistant.title', {}),
    knows: t('assistant.knows', { event: eventName, area: word(area) }),
    close: t('assistant.close', {}),
  };
}
