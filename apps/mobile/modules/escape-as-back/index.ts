import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

/** Android only, and absent from a build made before it was added. */
export const EscapeAsBackView: ComponentType<
  ViewProps & {
    backBeneath?: boolean;
    leaving?: boolean;
    asksOnKeys?: boolean;
    onKeysBack?: (() => void) | undefined;
  }
> | null =
  requireOptionalNativeModule('EscapeAsBack') == null ? null : requireNativeView('EscapeAsBack');
