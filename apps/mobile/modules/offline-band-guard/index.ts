import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import { Platform, type ViewProps } from 'react-native';

interface GuardProps extends ViewProps {
  durationMillis: number;
  countTaps: boolean;
  onTouchHeld?: (() => void) | undefined;
}

const guard = requireOptionalNativeModule<{ hasRowsRecoveryView?: boolean }>('OfflineBandGuard');

export const OfflineBandGuardView: ComponentType<GuardProps> | null =
  guard == null ? null : requireNativeView('OfflineBandGuard');

export const OfflineRowsRecoveryView: ComponentType<ViewProps & { offline: boolean }> | null =
  Platform.OS === 'android' && guard?.hasRowsRecoveryView === true
    ? requireNativeView('OfflineBandGuard', 'OfflineRowsRecoveryView')
    : null;
