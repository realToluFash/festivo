import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import { Platform, type ViewProps } from 'react-native';

export interface PageSides {
  landscape: boolean;
  left: number;
  right: number;
}

interface TurnHoldProps extends ViewProps {
  /** The sides the page is laid out for in the commit that sets them, in dp. */
  page: PageSides;
}

export const TurnHoldView: ComponentType<TurnHoldProps> | null =
  Platform.OS === 'android' && requireOptionalNativeModule('TurnHold') != null
    ? requireNativeView('TurnHold')
    : null;
