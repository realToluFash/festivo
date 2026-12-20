import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

interface GuardProps extends ViewProps {
  durationMillis: number;
  countTaps: boolean;
  onTouchHeld?: (() => void) | undefined;
}

export const OfflineBandGuardView: ComponentType<GuardProps> | null =
  requireOptionalNativeModule('OfflineBandGuard') == null
    ? null
    : requireNativeView('OfflineBandGuard');
