import { tokens } from '../../theme/tokens.ts';

/** The boards' filled marks, dark to light across each one; no scheme has them yet. */
export const JEWELS = {
  violet: ['#3D22C4', '#5A3DF0', 'rgba(61,34,196,0.2)'],
  topaz: ['#A83A06', '#C2500C', 'rgba(168,58,6,0.2)'],
  ruby: ['#A8172F', '#D0304B', 'rgba(168,23,47,0.2)'],
  emerald: ['#04694D', '#0A7F5E', 'rgba(4,105,77,0.2)'],
  slate: ['#262A40', '#454B6B', 'rgba(38,42,64,0.2)'],
  plum: ['#8A1C7C', '#B0359F', 'rgba(138,28,124,0.2)'],
} as const;

export type Jewel = keyof typeof JEWELS;

const LIGHT =
  'radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 60%)';

export function jewelFill(jewel: Jewel) {
  const [dark, bright, trace] = JEWELS[jewel];

  return {
    backgroundColor: dark,
    backgroundImage: `${LIGHT}, linear-gradient(120deg, ${dark} 0%, ${bright} 100%)`,
    boxShadow: `0 1px 2px ${trace}`,
  };
}

export function tileFill(colour: string) {
  return {
    backgroundColor: colour,
    backgroundImage:
      'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 52%, rgba(13,13,18,0.08) 100%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 1px 2px rgba(20,22,28,0.12)',
  };
}

export const BOARD = {
  colorPage: tokens.colorInset,
  colorHairline: tokens.colorNeutralFill,
  colorChevron: tokens.colorInkTertiary,
  colorLine: '#D7D7DF',
  colorTrackStrip: '#E9E9EF',
  colorDone: '#1E9A64',
  colorReady: '#04694D',
  colorGuests: '#3B7DD8',
  colorAbout: '#2A9D8F',
  colorNextBorder: '#DBD4FC',
  colorReplyGrey: '#6B7280',
  colorReplyMaybe: '#B7791F',
  colorReplyMaybeFill: '#FBF1DC',
  colorReplyMaybeInk: '#8A5A12',
  colorCoverPill: 'rgba(255,255,255,0.22)',
  colorNowRing: 'rgba(196,43,28,0.55)',
  colorSun: '#F5B83D',
  colorRose: '#F08FA8',
  coverFill: 'linear-gradient(135deg, #5A3DF0 0%, #6A3FE0 55%, #8A42C8 100%)',
  coverMark: 'linear-gradient(135deg, #5A3DF0 0%, #8A42C8 100%)',
  coverShade:
    'linear-gradient(180deg, rgba(13,13,18,0.30) 0%, rgba(13,13,18,0.44) 45%, rgba(13,13,18,0.66) 100%)',
  coverShadeAcross:
    'linear-gradient(90deg, rgba(13,13,18,0.52) 0%, rgba(13,13,18,0.40) 60%, rgba(13,13,18,0.30) 100%)',
  coverShadow: '0 1px 2px rgba(20,22,28,0.04), 0 10px 20px -16px rgba(90,61,240,0.26)',
  shadowCard: '0 1px 2px rgba(20,22,28,0.04), 0 8px 24px rgba(20,22,28,0.05)',
  bandFill: 'linear-gradient(120deg, #A83A06 0%, #C2500C 100%)',
  colorToastPill: 'rgba(255,255,255,0.18)',
  shadowToast: '0 2px 4px rgba(20,22,28,0.05), 0 20px 50px rgba(20,22,28,0.2)',
  footFade: 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 28px)',
  barFade: 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 6px)',
  shadowChosen: '0 1px 3px rgba(13,13,18,0.12)',
  radiusCard: 18,
  radiusCover: 22,
  radiusFailed: 22,
  gapCards: 16,
  gapTop: 12,
} as const;
