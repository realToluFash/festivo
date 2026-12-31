import type { EventId } from './guestAppModel.ts';

export const LOOK = {
  accent: '#5A3DF0',
  ink: '#0D0D12',
  second: '#565666',
  third: '#9898A6',
  page: '#F4F4F7',
  card: '#FFFFFF',
  line: '#E4E4EC',
  control: '#D7D7DF',
  field: '#888897',
  tint: '#EEECFE',
  quiet: '#EFEFF4',
  segment: '#E6E6EE',
  offline: '#E9E9F0',
  done: '#1E9A64',
  doneText: '#176B47',
  doneTint: '#E8F5EE',
  wait: '#B7791F',
  waitText: '#8A5A12',
  waitTint: '#FBF1DC',
  bad: '#C42B1C',
  badText: '#A3241A',
  badTint: '#FDECE4',
  grey: '#6B7280',
  white: '#FFFFFF',
  whiteSoft: 'rgba(255,255,255,0.88)',
  glass: 'rgba(255,255,255,0.2)',
  dark: '#17171D',
  dusk: '#23315E',
} as const;

export const SHADOW = '0 1px 2px rgba(20,22,28,0.04), 0 8px 24px rgba(20,22,28,0.05)';
export const LIFT = '0 2px 6px rgba(20,22,28,0.06), 0 12px 32px rgba(20,22,28,0.12)';
export const PRIMARY_SHADOW = '0 8px 20px rgba(90,61,240,0.26)';

export const ART_COLOURS: Readonly<Record<EventId, readonly [from: string, to: string]>> = {
  ireti: ['#0F6B57', '#0B3329'],
  wedding: ['#5234C9', '#291658'],
  dinner: ['#7A2A49', '#33101F'],
  kemi: ['#B24468', '#571B39'],
  lunch: ['#66686F', '#34363C'],
};
