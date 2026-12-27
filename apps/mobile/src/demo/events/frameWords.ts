import type { FrameIn } from '../assistant/assistantModel.ts';
import type { AreaKey } from './EventsSample.ts';
import { AREA_WORDS, W } from './EventsWords.ts';

export type FrameKey = AreaKey | 'more' | 'closeMore' | 'events' | 'backToEvents';

type Place = Exclude<FrameKey, AreaKey>;

const FRAME_EN: Record<Place, string> = {
  more: W.more,
  closeMore: W.closeMore,
  events: W.events,
  backToEvents: `Back to ${W.events}`,
};

const FRAME_KEY: Record<Place, string> = {
  more: 'eventNav.more',
  closeMore: 'eventNav.closeMore',
  events: 'eventsScreen.title',
  backToEvents: 'eventsScreen.backToEvents',
};

const areaOf = (key: FrameKey): key is AreaKey => key in AREA_WORDS;

/** The frame's navigation words (the areas, More, ‹ Events) in its locale: main's English, or the catalogue's (sc-3983, qa3's #187391, #7553). */
export function frameWordOf(
  frameIn: FrameIn,
  t: (key: string) => string,
): (key: FrameKey) => string {
  if (frameIn === 'en') return (key) => (areaOf(key) ? AREA_WORDS[key] : FRAME_EN[key]);

  return (key) => t(areaOf(key) ? `eventNav.${key}` : FRAME_KEY[key]);
}
