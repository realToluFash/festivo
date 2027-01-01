import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type DayChoiceProps = ViewProps & {
  /** A day was tapped in the calendar inside, the highlighted one included; turning to another month or year is not one. */
  onChooseDay: () => void;
};

/** iOS only, and absent from a build made before it was added (sc-221458). */
export const DayChoiceView: ComponentType<DayChoiceProps> | null =
  requireOptionalNativeModule('DayChoice') == null ? null : requireNativeView('DayChoice');
