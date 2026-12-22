import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, Ref } from 'react';
import type { ViewProps } from 'react-native';

export type EscapeAsBackHandle = {
  hideKeysBeforeLeaving?: () => Promise<void>;
  untilSwipeEnds?: () => Promise<void>;
};

/** Android only, and absent from a build made before it was added. */
export const EscapeAsBackView: ComponentType<
  ViewProps & {
    backBeneath?: boolean;
    leaving?: boolean;
    asksOnKeys?: boolean;
    deferBackUntilDecorDetach?: boolean | undefined;
    onKeysBack?: (() => void) | undefined;
    ref?: Ref<EscapeAsBackHandle> | undefined;
  }
> | null =
  requireOptionalNativeModule('EscapeAsBack') == null ? null : requireNativeView('EscapeAsBack');
