import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import { Platform, type ViewProps } from 'react-native';

interface ScreenReaderFocus {
  hasTabCycleView?: boolean;
  hasSheetTurnFocusView?: boolean;
  hasHeaderExitView?: boolean;
  hasUnofferedFocusView?: boolean;
  hasWrittenOrderView?: boolean;
  hasRetryFocusView?: boolean;
  /** Whether VoiceOver's or TalkBack's focus is on the view with this tag, or inside it. */
  holds(viewTag: number): Promise<boolean>;
  /** Android only, absent on older builds. Resolves true if TalkBack takes focus or already has focus on or inside the view, and false if the view is hidden or focus fails. */
  focus?: (viewTag: number) => Promise<boolean>;
  /** Android only, absent on older builds. For half a second, asks for focus on the view once more if it lands on the control with `strayId` with no touch or key. */
  keepFocusFrom?: (viewTag: number, strayId: string) => Promise<void>;
  /** Android only, absent on older builds. As `keepFocusFrom` for the second and a half after the keyboard opens, and only while the view has input focus. */
  keepFieldFocusFrom?: (viewTag: number, strayId: string) => Promise<void>;
  watchFocusHandoff?: (
    tag: number,
    key: string,
    stops: readonly [string, string],
    waitForArrival?: boolean,
  ) => Promise<void>;
  arriveFocusHandoff?: (key: string) => Promise<void>;
  stopFocusHandoff?: (key: string) => Promise<void>;
  watchListFocus?: (
    viewTag: number,
    sectionIds: readonly string[],
    rowPrefix: string,
    titleId: string,
  ) => Promise<void>;
  unwatchListFocus?: (viewTag: number) => Promise<void>;
  /** Android only, absent on older builds. Resolves true when the input's Tab link is set. */
  setInputNextFocusForward?: (viewTag: number, nextTag: number) => Promise<boolean>;
  /** Android only, absent on older builds. Moves a keyboard's focus from the Try again with this tag to the `RetryFocusView` around it. */
  holdRetryFocus?: (retryTag: number) => Promise<void>;
  claimDockedPanelFocus?: (openerTag: number) => Promise<boolean>;
  finishDockedPanelFocus?: (openerTag: number, stops: readonly number[]) => Promise<boolean>;
  cancelDockedPanelFocus?: (openerTag: number) => Promise<void>;
  discardUnclaimedDockedPanelFocus?: (openerTag: number | null) => Promise<void>;
}

/** Absent from a build made before it was added. */
export const screenReaderFocusModule =
  requireOptionalNativeModule<ScreenReaderFocus>('ScreenReaderFocus');

type TabCycle = readonly [page: string, bar: string, skippedStop?: string];

export const TabCycleView: ComponentType<
  ViewProps & { cycle?: TabCycle; dockedPanelOpener?: boolean }
> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasTabCycleView === true
    ? requireNativeView('ScreenReaderFocus', 'TabCycleView')
    : null;

export const HeaderExitView: ComponentType<ViewProps> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasHeaderExitView === true
    ? requireNativeView('ScreenReaderFocus', 'HeaderExitView')
    : null;

export const WrittenOrderView: ComponentType<ViewProps> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasWrittenOrderView === true
    ? requireNativeView('ScreenReaderFocus', 'WrittenOrderView')
    : null;

export const RetryFocusView: ComponentType<
  ViewProps & {
    asked: number;
    pending: boolean;
    retryId: string;
    cardId: string;
    rowPrefix: string;
    topInset: number;
    bottomInset: number;
  }
> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasRetryFocusView === true
    ? requireNativeView('ScreenReaderFocus', 'RetryFocusView')
    : null;

export const UnofferedFocusView: ComponentType<ViewProps & { headId?: string | undefined }> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasUnofferedFocusView === true
    ? requireNativeView('ScreenReaderFocus', 'UnofferedFocusView')
    : null;

export const SheetTurnFocusView: ComponentType<
  ViewProps & { headingId: string; landscape: boolean; watching: boolean }
> | null =
  Platform.OS === 'android' && screenReaderFocusModule?.hasSheetTurnFocusView === true
    ? requireNativeView('ScreenReaderFocus', 'SheetTurnFocusView')
    : null;
