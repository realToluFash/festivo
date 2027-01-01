import { type ComponentProps, type ReactNode, useContext, useEffect, useState } from 'react';

import { DatePickerCard } from '../../components/datePicker/DatePickerCard.tsx';
import { PickerLayer as AppLayer, type Picking } from '../../components/MomentPick.tsx';
import { LinkOpens } from './linkOpens.ts';
import { useNoSwipeBack } from './useNoSwipeBack.ts';

export { MomentBox, pick, rememberOpener } from '../../components/MomentPick.tsx';
export type { Picking };

type LayerProps = ComponentProps<typeof AppLayer>;

function LinkedCard(props: LayerProps) {
  const link = useContext(LinkOpens);
  const [begins] = useState(link.peek);
  useNoSwipeBack();
  useEffect(() => link.letGo(), [link]);

  return <DatePickerCard {...props} begins={begins} />;
}

/** The app’s, which a link may open on a day, a title or a place of its own. */
export function PickerLayer(props: LayerProps) {
  return props.picking.mode === 'date' ? <LinkedCard {...props} /> : <AppLayer {...props} />;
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
