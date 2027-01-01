import type { FrameIn } from '../assistant/assistantModel.ts';
import type { TopScreen } from '../openedFrom.ts';
import type { AreaKey } from './EventsSample.ts';
import { AREA_WORDS, W } from './EventsWords.ts';
import { BACK_KEY } from './opener.ts';

type More = 'more' | 'closeMore';
type BackTo = `backTo:${TopScreen}`;

export type FrameKey = AreaKey | More | TopScreen | BackTo;

const SCREEN_EN: Record<TopScreen, string> = {
  today: 'Today',
  events: W.events,
  calendar: 'Calendar',
  notifications: 'Notifications',
  event: 'Event',
};

interface Words {
  (key: string): string;
  (key: string, put: Readonly<Record<string, string>>): string;
}

const isMore = (key: FrameKey): key is More => key === 'more' || key === 'closeMore';
const areaOf = (key: FrameKey): key is AreaKey => key in AREA_WORDS;
const isScreen = (key: FrameKey): key is TopScreen => key in SCREEN_EN;
const screenBehind = (key: BackTo) => key.slice('backTo:'.length) as TopScreen;

/** The frame's navigation words (the areas, More, ‹ Events) in its locale: main's English, or the catalogue's (sc-3983, qa3's #187391, #7553). */
export function frameWordOf(frameIn: FrameIn, t: Words): (key: FrameKey) => string {
  if (frameIn === 'en')
    return (key) => {
      if (areaOf(key)) return AREA_WORDS[key];
      if (isMore(key)) return W[key];

      return isScreen(key) ? SCREEN_EN[key] : `Back to ${SCREEN_EN[screenBehind(key)]}`;
    };

  return (key) => {
    if (areaOf(key) || isMore(key)) return t(`eventNav.${key}`);
    if (isScreen(key)) return t(BACK_KEY[key]);
    const screen = screenBehind(key);

    return screen === 'events'
      ? t('eventsScreen.backToEvents')
      : t('frame.backTo', { place: t(BACK_KEY[screen]) });
  };
}
