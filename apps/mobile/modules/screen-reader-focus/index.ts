import { requireOptionalNativeModule } from 'expo';

interface ScreenReaderFocus {
  /** Whether VoiceOver's or TalkBack's focus is on the view with this tag, or inside it. */
  holds(viewTag: number): Promise<boolean>;
}

/** Absent from a build made before it was added. */
export const screenReaderFocusModule =
  requireOptionalNativeModule<ScreenReaderFocus>('ScreenReaderFocus');
