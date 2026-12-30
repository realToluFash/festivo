import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

import { UnofferedFocusView } from '../../modules/screen-reader-focus/index.ts';

/** Holds a page whose late rows must not take an Android keyboard's focus and scroll it (sc-214644). With a `headId`, Tab follows the order the page is written in, the view with that `nativeID` first (sc-217675). */
export const UnofferedFocus: ComponentType<ViewProps & { headId?: string | undefined }> =
  UnofferedFocusView ?? View;
