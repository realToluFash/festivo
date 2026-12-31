import { type ComponentProps, type ReactNode, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import {
  MomentBox as AppBox,
  PickerLayer as AppLayer,
  pick as openAsTheApp,
} from '../../components/MomentPick.tsx';
import { bothRefs } from '../../components/Screen.tsx';
import { DatePickerCard, type Picking } from './DatePickerCard.tsx';
import { rememberOpener } from './opener.ts';

export { rememberOpener };
export type { Picking };

export const pick: (picking: Picking, hold: (picking: Picking) => void) => void = openAsTheApp;

/** The app’s, with the calendar in the demo’s own card. The clock stays as it is. */
export function PickerLayer(props: { picking: Picking; locale: string; onClose: () => void }) {
  return props.picking.mode === 'date' ? <DatePickerCard {...props} /> : <AppLayer {...props} />;
}

export function pickerOver(
  picking: Picking | null,
  locale: string,
  onClose: () => void,
): { layer: ReactNode; onClose: () => void } | null {
  return picking == null
    ? null
    : { layer: <PickerLayer picking={picking} locale={locale} onClose={onClose} />, onClose };
}

export function MomentBox({ ref, onPress, ...props }: ComponentProps<typeof AppBox>) {
  const own = useRef<ViewInstance>(null);

  return (
    <AppBox
      {...props}
      ref={bothRefs(own, ref)}
      onPress={() => {
        rememberOpener(own);
        onPress();
      }}
    />
  );
}
