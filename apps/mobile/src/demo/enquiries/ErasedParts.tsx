import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  DeleteFoot,
  DeleteSheet as DeleteSheetKit,
  ErasedChip,
  ErasedStatus,
  WarningLine,
  WarningNote,
  WonNote as WonNoteKit,
} from '../../components/EnquiryErased.tsx';
import { PagePart } from '../../components/EnquiryParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { openEvent } from '../events/openEvent.ts';
import { CREATED_ID } from '../events/NewEvent.tsx';
import {
  type Consultation,
  CW,
  dayWords,
  earliestFirst,
  leaderOf,
  timesWords,
} from './ConsultationsModel.ts';
import { ERASE_WORDS as E, WON_EVENT } from './EraseModel.ts';

export { DeleteFoot, ErasedChip, ErasedStatus, WarningLine, WarningNote };

export function ErasedConsultations({
  wide,
  list,
  locale,
}: {
  wide: boolean;
  list: readonly Consultation[];
  locale: string;
}) {
  if (list.length === 0) return null;

  return (
    <PagePart wide={wide} title={E.consultations} testID="enquiry.erased.consultations">
      {earliestFirst(list).map((one) => {
        const leader = leaderOf(one);
        const words = [
          dayWords(one, locale),
          timesWords(one, locale),
          CW.how[one.how],
          leader == null ? null : E.ledBy(leader.name),
        ].filter((part) => part != null);

        return (
          <View
            key={one.id}
            style={styles.consultation}
            accessible
            accessibilityLabel={words.join(', ')}
            testID={`enquiry.erased.consultation.${one.id}`}
          >
            <Text size={16} weight="semibold" accessible={false}>
              {words[0]}
            </Text>
            <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
              {words.slice(1).join(' · ')}
            </Text>
          </View>
        );
      })}
    </PagePart>
  );
}

/** The product's note, with the way to the event the demo's Won enquiry became. */
export function WonNote() {
  return (
    <WonNoteKit
      after={
        <View style={styles.start}>
          <TextAction
            label={WON_EVENT}
            after="chevron"
            wraps
            onPress={() => openEvent(CREATED_ID, { state: 'from-enquiry' })}
            testID="enquiry.won.event"
          />
        </View>
      }
    />
  );
}

export function DeleteSheet(props: Omit<ComponentProps<typeof DeleteSheetKit>, 'won'>) {
  return <DeleteSheetKit {...props} won={<WonNote />} />;
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  start: { flexDirection: 'row', alignItems: 'flex-start' },
  consultation: {
    gap: 2,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
});
