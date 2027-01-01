import { Platform } from 'react-native';

import { EscapeAsBackView } from '../../../modules/escape-as-back/index.ts';

/** Expo Go has no EscapeAsBack: there Android takes a window down on Escape and says nothing. React Native still finds the window's buttons under a finger on the page, unless its place on the page takes no touches. */
export const closesUnheard = (): boolean => Platform.OS === 'android' && EscapeAsBackView == null;
