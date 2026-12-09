import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export type PasteControlProps = ViewProps & {
  backgroundColor: string;
  foregroundColor: string;
  onPasted: (event: NativeSyntheticEvent<{ text: string }>) => void;
};

/** iOS 16 on, and absent from Expo Go and from a build made before it was added (sc-57731). */
export const PasteControlView: ComponentType<PasteControlProps> | null =
  requireOptionalNativeModule('PasteControl') == null ? null : requireNativeView('PasteControl');
