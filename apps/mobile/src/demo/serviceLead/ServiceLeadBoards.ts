import { STATE_KEYS, stateOf } from './leadStates.ts';

const LINK = '/demo/service-lead';
const shown = STATE_KEYS.map((key) => {
  const { title, what } = stateOf(key);

  return { title, what, href: `${LINK}?state=${key}` };
});

const inWords = (words: string, language: string) => ({
  title: `Service, in ${language}`,
  what: 'Every state takes the same words',
  href: `${LINK}?state=on&words=${words}`,
});

export const SERVICE_LEAD_BOARDS = [
  ...shown,
  inWords('es', 'Spanish'),
  inWords('fr', 'French'),
  inWords('pt', 'Portuguese'),
];
