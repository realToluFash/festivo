import type { Seating } from '@soirely/api-client';
import { guestOf } from '@soirely/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { api } from '../../api.ts';
import { listRows } from '../../kit/seatingList.ts';
import { kindWords, placeName, sectionWords } from '../../kit/seatingWords.ts';
import { Row, SectionHead, TextAction } from '../SummaryRows.tsx';
import type { SeatingOpens } from './EventSeating.tsx';
import { GlyphTile, ShapeTile } from './SeatingMarks.tsx';

/** The Seat card of a guest's details (sc-4027): where they sit with Change, or No seat with Seat. Nothing without a plan, or while they may not be seated. */
export function GuestSeat({
  eventId,
  guestId,
  manages,
  onSeating,
}: {
  eventId: string;
  guestId: string;
  manages: boolean;
  onSeating: (opens: SeatingOpens) => void;
}) {
  const { t } = useTranslation();
  const [read, setRead] = useState<{ for: string; seating: Seating } | null>(null);

  useEffect(() => {
    let live = true;

    api.seating(eventId).then(
      (seating) => live && setRead({ for: guestId, seating }),
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [eventId, guestId]);

  const plan = read?.for === guestId ? read.seating.plan : null;
  const guest = plan == null ? null : guestOf(plan, guestId);

  if (plan == null || guest == null) return null;
  const seat = guest.seat;
  const row = seat == null ? null : listRows(plan).find((one) => one.id === seat.id);

  return (
    <View testID="guest.seat">
      <SectionHead title={t('seating.seatBlock')} />
      <Row
        title={
          row == null || seat == null
            ? t('seating.noSeat')
            : t('seating.tableSeat', { table: placeName(t, row), seat: seat.seat })
        }
        line={
          row == null
            ? t('seating.notSeatedYet')
            : `${sectionWords(t, plan, row)} · ${kindWords(t, row)}`
        }
        lead={
          row == null ? <GlyphTile name="seating" /> : <ShapeTile plan={plan} item={row.item} />
        }
        trail={
          manages ? (
            <TextAction
              label={t(row == null ? 'seating.seatBlock' : 'seating.change')}
              onPress={() =>
                onSeating(
                  seat == null
                    ? { kind: 'pick', guestId }
                    : { kind: 'chair', placeId: seat.id, seat: seat.seat },
                )
              }
              testID={row == null ? 'guest.seat.seat' : 'guest.seat.change'}
            />
          ) : undefined
        }
      />
    </View>
  );
}
