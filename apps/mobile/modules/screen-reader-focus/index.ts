import { requireOptionalNativeModule } from 'expo';

interface ScreenReaderFocus {
  /** Whether VoiceOver's or TalkBack's focus is on the view with this tag, or inside it. */
  holds(viewTag: number): Promise<boolean>;
  /** Android only, absent on older builds. Resolves true if TalkBack takes focus or already has focus on or inside the view, and false if the view is hidden or focus fails. */
  focus?: (viewTag: number) => Promise<boolean>;
  watchListFocus?: (viewTag: number, sourceId: string, destinationId: string) => Promise<void>;
  unwatchListFocus?: (viewTag: number) => Promise<void>;
  /** Android only, absent on older builds. Resolves true when the input's Tab link is set. */
  setInputNextFocusForward?: (viewTag: number, nextTag: number) => Promise<boolean>;
}

/** Absent from a build made before it was added. */
export const screenReaderFocusModule =
  requireOptionalNativeModule<ScreenReaderFocus>('ScreenReaderFocus');
