import type { FrameIn } from '../assistant/assistantModel.ts';
import type { AreaKey } from './EventsSample.ts';
import { AREA_WORDS, W } from './EventsWords.ts';

export type FrameKey =
  | AreaKey
  | 'more'
  | 'closeMore'
  | 'today'
  | 'events'
  | 'calendar'
  | 'backToToday'
  | 'backToEvents'
  | 'backToCalendar';

type Place = Exclude<FrameKey, AreaKey>;

const FRAME_EN: Record<Place, string> = {
  more: W.more,
  closeMore: W.closeMore,
  events: W.events,
  backToEvents: `Back to ${W.events}`,
  today: 'Today',
  backToToday: 'Back to Today',
  calendar: 'Calendar',
  backToCalendar: 'Back to Calendar',
};

interface Words {
  (key: string): string;
  (key: string, put: Readonly<Record<string, string>>): string;
}

const PLACED = { backToToday: 'todayScreen.tab.today', backToCalendar: 'calendar.title' } as const;

const FRAME_KEY: Record<Exclude<Place, keyof typeof PLACED>, string> = {
  more: 'eventNav.more',
  closeMore: 'eventNav.closeMore',
  today: PLACED.backToToday,
  events: 'eventsScreen.title',
  calendar: PLACED.backToCalendar,
  backToEvents: 'eventsScreen.backToEvents',
};

const areaOf = (key: FrameKey): key is AreaKey => key in AREA_WORDS;

/** The frame's navigation words (the areas, More, ‹ Events) in its locale: main's English, or the catalogue's (sc-3983, qa3's #187391, #7553). */
export function frameWordOf(frameIn: FrameIn, t: Words): (key: FrameKey) => string {
  if (frameIn === 'en') return (key) => (areaOf(key) ? AREA_WORDS[key] : FRAME_EN[key]);

  return (key) => {
    if (key === 'backToToday' || key === 'backToCalendar')
      return t('frame.backTo', { place: t(PLACED[key]) });

    return t(areaOf(key) ? `eventNav.${key}` : FRAME_KEY[key]);
  };
}
