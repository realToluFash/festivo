import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export const SeatingPlanHoldView: ComponentType<ViewProps> | null =
  requireOptionalNativeModule('SeatingPlanHold') == null
    ? null
    : requireNativeView('SeatingPlanHold');
