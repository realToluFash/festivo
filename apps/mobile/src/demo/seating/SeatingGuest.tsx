import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Row, TextAction } from '../../components/SummaryRows.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Shown as EventShown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { BlockHead } from '../guests/GuestsParts.tsx';
import type { SampleGuest } from '../guests/GuestsSample.ts';
import { GuestsScreen } from '../guests/GuestsScreen.tsx';
import type { Leave } from '../guests/HeldDraft.ts';
import type { Action } from './SeatingActs.ts';
import { type Seating, itemOf, seatOf, seatedId, sectionName, shapeWord } from './SeatingModel.ts';
import { tile } from './SeatingSheets.tsx';
import { W, say } from './SeatingWords.ts';

type Go = (action: Action) => void;

/** A guest's seat, from the plan the demo holds (sc-4027, sc-145124): the phone's guest page and the tablet's Seat card both show this row. None for a guest the plan does not list. */
export function seatRow(m: Seating, go: Go, name: string) {
  const seat = seatOf(m, name);
  const it = seat == null ? null : itemOf(m, seat.item);
  const party = m.tray.find((p) => p.lead === name);
  if (seat != null && it != null)
    return (
      <Row
        title={say.tableSeat(it.name, seat.chair + 1)}
        line={`${sectionName(m, it)} · ${shapeWord(it)}`}
        lead={tile(m, it)}
        trail={
          m.readOnly ? undefined : (
            <TextAction
              label={W.change}
              onPress={() =>
                go({ type: 'fromGuest', pick: seatedId(seat.item, seat.chair), seated: true })
              }
              testID="seating.guest.change"
            />
          )
        }
      />
    );
  if (party == null) return null;
  return (
    <Row
      title={W.noSeat}
      line={W.notSeatedYet}
      lead={
        <View style={styles.seatTile}>
          <Glyph name="seating" size={20} ink={tokens.colorInkSecondary} />
        </View>
      }
      trail={
        m.readOnly ? undefined : (
          <TextAction
            label={W.seatBlock}
            onPress={() => go({ type: 'fromGuest', pick: party.id, seated: false })}
            testID="seating.guest.seat"
          />
        )
      }
    />
  );
}

/** A guest's Seat card on a tablet (sc-145124): the Guests demo's block heading over the seat row. */
function SeatCard({ m, go, name, leave }: { m: Seating; go: Go; name: string; leave: Leave }) {
  const row = seatRow(m, (action) => leave(() => go(action)), name);
  if (row == null) return null;
  return (
    <View testID="seating.guest">
      <BlockHead title={W.seatBlock} />
      {row}
    </View>
  );
}

/** On a tablet, a guest's details are the Guests demo's own (sc-3785), with the Seat card added; Seating in the nav comes back to the plan. */
export function SeatingGuest({
  m,
  go,
  event,
  now,
  more,
  onMore,
  onArea,
  onRemind,
}: {
  m: Seating;
  go: Go;
  event: EventShown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
  onRemind: (guest: SampleGuest) => void;
}) {
  const open = m.guest === 'seat' ? 'kwame' : 'marta';
  return (
    <GuestsScreen
      key={open}
      state={null}
      event={event}
      now={now}
      more={more}
      onMore={onMore}
      onArea={(area) => (area === 'seating' ? go({ type: 'closeGuest' }) : onArea(area))}
      openArea="seating"
      badge={null}
      filterFrom={null}
      onWrite={() => onArea('messages')}
      onConversation={() => onArea('messages')}
      onRemind={onRemind}
      onMakeLive={() => undefined}
      openOn={open}
      renderSeat={(guest, leave) => <SeatCard m={m} go={go} name={guest.name} leave={leave} />}
    />
  );
}

const styles = StyleSheet.create({
  seatTile: {
    width: 40,
    height: 40,
    borderRadius: tokens.spaceLg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
});
