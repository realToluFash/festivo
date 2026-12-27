import { tokens } from '../../theme/tokens.ts';

export type Gradient = readonly [from: string, to: string];

/** The sheet's colours that have no token yet, as its boards draw them (sc-190515's look). */
export const LOOK = {
  primary: ['#3D22C4', '#5A3DF0'],
  attention: ['#A83A06', '#C2500C'],
  done: ['#04694D', '#0A7F5E'],
  broken: ['#A8172F', '#D0304B'],
  denied: ['#262A40', '#454B6B'],
  onGradient: '#FFFFFF',
  onGradientTile: 'rgba(255,255,255,0.2)',
  verbOff: '#E9E9EF',
  clockTile: tokens.optionBlue,
  radiusPhone: 30,
  radiusWide: 24,
  radiusAsk: 22,
  askWidth: 313,
} as const;
