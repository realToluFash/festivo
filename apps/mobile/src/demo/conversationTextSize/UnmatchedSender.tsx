import { matchEmailHint } from '@soirely/domain';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { SearchField } from '../../components/EventsSearch.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { FocusedScreen } from '../../components/SummaryOverlays.tsx';
import { Row } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { SheetHead } from '../../components/budget/MarkPaid.tsx';
import { NoGuestsMatch } from '../../components/messages/ToPanels.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { guestsFound, pickableGuests, UNMATCHED_ADDRESS } from './conversationTextSizeRules.ts';

/** sc-195818: the could-not-match line and Choose the guest, a pill as tall as its words so the label wraps whole at any text size rather than clipping. */
export function UnmatchedAction({
  opener,
  onChoose,
  tried,
}: {
  opener: RefObject<ViewInstance | null>;
  onChoose: () => void;
  tried: string | null;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.action} testID="demo.conversationTextSize.unmatched">
      <Text size={14.5} style={styles.secondary}>
        {t('eventMessages.couldntMatch', { address: UNMATCHED_ADDRESS })}
      </Text>
      <Pill
        ref={opener}
        label={t('eventMessages.chooseGuest')}
        grows
        onPress={onChoose}
        testID="demo.conversationTextSize.chooseGuest"
      />
      {tried != null && (
        <DemoOnly title="Nothing is sent">
          <Text size={tokens.typeSmall.size}>
            {`In the product, This is ${tried} merges the sender’s messages into ${tried}’s conversation (sc-3976). The demo keeps the sender Not matched.`}
          </Text>
        </DemoOnly>
      )}
    </View>
  );
}

/** Who is this? for the unmatched sender, as the product opens it: a sheet on a phone, the focused screen on a tablet. A copy of the product's MatchGuest in PersonConversation.tsx, which a design pull request may not export: a change to one is made to the other. */
export function WhoIsThis({
  phone,
  opener,
  onClose,
  onConfirm,
}: {
  phone: boolean;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
  onConfirm: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const guests = pickableGuests();
  const found = guestsFound(guests, query);
  const selected = guests.find((guest) => guest.id === picked);
  const title = t('eventMessages.whoIsThis');
  const label = t('eventMessages.thisIs', { name: selected?.name ?? '' });
  const confirm = () => {
    if (selected != null) onConfirm(selected.name);
  };
  const body = (
    <>
      <Text size={14} weight="medium" style={[styles.secondary, styles.sender]}>
        {UNMATCHED_ADDRESS}
      </Text>
      <SearchField
        typed={query}
        off={false}
        width={null}
        label={t('eventMessages.searchGuests')}
        onTyped={setQuery}
        onSearch={() => undefined}
        onClear={() => setQuery('')}
        testID="demo.conversationTextSize.match.search"
      />
      <View accessibilityRole="radiogroup">
        {found.map((guest) => (
          <Row
            key={guest.id}
            title={guest.name}
            line={guest.email}
            lead={<RadioMark on={picked === guest.id} />}
            accent={picked === guest.id}
            pad={tokens.spaceSm}
            onPress={() => setPicked(guest.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: picked === guest.id }}
          />
        ))}
      </View>
      {found.length === 0 && query.trim() !== '' && (
        <NoGuestsMatch
          onClear={() => setQuery('')}
          testID="demo.conversationTextSize.match.clear"
        />
      )}
      {selected != null && (
        <Text size={13.5} weight="medium" style={styles.secondary}>
          {matchEmailHint(UNMATCHED_ADDRESS, selected.name, t)}
        </Text>
      )}
    </>
  );

  if (!phone)
    return (
      <FocusedScreen
        open
        title={title}
        verb={selected == null ? null : { label, on: true, onPress: confirm }}
        onCancel={onClose}
        opener={opener}
        testID="demo.conversationTextSize.match"
      >
        {body}
      </FocusedScreen>
    );

  return (
    <Sheet
      open
      onClose={onClose}
      scrimLabel={t('eventMessages.cancel')}
      scrimKeysFirst
      opener={opener}
      testID="demo.conversationTextSize.match"
    >
      <SheetScrollView contentContainerStyle={styles.picker} keyboardShouldPersistTaps="handled">
        <SheetHead title={title} off={false} onClose={onClose} />
        {body}
        {selected != null && <Pill label={label} grows onPress={confirm} />}
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  action: { gap: tokens.spaceMd },
  sender: { lineHeight: 14 * 1.45 },
  picker: {
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    paddingVertical: tokens.spaceXl,
  },
});
