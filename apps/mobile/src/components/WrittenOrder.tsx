import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

import { WrittenOrderView } from '../../modules/screen-reader-focus/index.ts';

/** Holds controls an Android keyboard's Tab reaches in the order they are written, whatever the display size (sc-218994). */
export const WrittenOrder: ComponentType<ViewProps> = WrittenOrderView ?? View;
