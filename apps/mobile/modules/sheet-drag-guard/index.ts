import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export const SheetDragGuardView: ComponentType<
  ViewProps & { stripHeight: number; touchSlop: number }
> | null =
  requireOptionalNativeModule('SheetDragGuard') == null
    ? null
    : requireNativeView('SheetDragGuard');
