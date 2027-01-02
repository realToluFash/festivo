import { Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';

const FAMILY = {
  regular: 'InstrumentSans-Regular',
  medium: 'InstrumentSans-Medium',
  semibold: 'InstrumentSans-SemiBold',
  bold: 'InstrumentSans-Bold',
} as const;

export type WeightName = keyof typeof FAMILY;

export const FONT_FACES = {
  [FAMILY.regular]: require('../../assets/fonts/instrument-sans/InstrumentSans-Regular.ttf'),
  [FAMILY.medium]: require('../../assets/fonts/instrument-sans/InstrumentSans-Medium.ttf'),
  [FAMILY.semibold]: require('../../assets/fonts/instrument-sans/InstrumentSans-SemiBold.ttf'),
  [FAMILY.bold]: require('../../assets/fonts/instrument-sans/InstrumentSans-Bold.ttf'),
} as Record<string, number>;

const HEAVIER = {
  regular: 'semibold',
  medium: 'semibold',
  semibold: 'bold',
  bold: 'bold',
} as const satisfies Record<WeightName, WeightName>;

/** The file for a weight, one step heavier under the phone's Bold text. */
export const faceFor = (weight: WeightName, bold = false): string =>
  FAMILY[bold ? HEAVIER[weight] : weight];

/** A field's face. Android draws Roboto for a weight it finds no file for, so the weight stays normal. */
export function inputFaced(style: StyleProp<TextStyle>): TextStyle {
  return {
    ...StyleSheet.flatten(style),
    fontFamily: FAMILY.regular,
    ...(Platform.OS === 'android' && { fontWeight: 'normal' }),
  };
}
