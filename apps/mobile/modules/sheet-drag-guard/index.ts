import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export type SheetDragEvent =
  { phase: 'move'; dy: number } | { phase: 'end'; dy: number; vy: number } | { phase: 'cancel' };

const guard = requireOptionalNativeModule<{ capturesDrag?: boolean }>('SheetDragGuard');

export const SheetDragGuardView: ComponentType<
  ViewProps & {
    stripHeight: number;
    touchSlop: number;
    onSheetDrag: (event: NativeSyntheticEvent<SheetDragEvent>) => void;
  }
> | null = guard?.capturesDrag === true ? requireNativeView('SheetDragGuard') : null;
