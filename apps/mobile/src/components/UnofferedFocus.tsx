import { View } from 'react-native';

import { UnofferedFocusView } from '../../modules/screen-reader-focus/index.ts';

/** Holds a page whose late rows must not take an Android keyboard's focus and scroll it (sc-214644). */
export const UnofferedFocus = UnofferedFocusView ?? View;
