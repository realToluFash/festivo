import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

interface KeyOrder {
  /** The views Tab and Shift-Tab go round, in order, by native tag; an empty round leaves Tab to iPadOS. */
  setRound(tags: readonly number[]): Promise<void>;
  /** Resolves true when the view took the keyboard's focus, false with no keyboard in use. */
  focus(tag: number): Promise<boolean>;
}

/** iOS only, and absent from a build made before it was added (sc-164484). */
export const keyOrderModule =
  Platform.OS === 'ios' ? requireOptionalNativeModule<KeyOrder>('KeyOrder') : null;
