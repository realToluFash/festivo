import { View } from 'react-native';

import { HeaderExitView } from '../../modules/screen-reader-focus/index.ts';

/** The view a scrolling page's header is drawn in, so an Android keyboard's Shift-Tab leaves it (sc-213938). */
export const HeaderRow = HeaderExitView ?? View;
