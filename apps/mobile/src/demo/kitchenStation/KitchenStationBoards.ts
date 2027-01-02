import { STATE_KEYS, stateOf } from './stationStates.ts';

const LINK = '/demo/service-station';
const shown = STATE_KEYS.map((key) => {
  const { title, what } = stateOf(key);

  return { title, what, href: `${LINK}?state=${key}` };
});

const inWords = (words: string, language: string) => ({
  title: `Hot kitchen, in ${language}`,
  what: 'Every state takes the same words',
  href: `${LINK}?state=hot-kitchen&words=${words}`,
});

export const KITCHEN_STATION_BOARDS = [
  ...shown,
  inWords('es', 'Spanish'),
  inWords('fr', 'French'),
  inWords('pt', 'Portuguese'),
];
