import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useShell } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { EMPTY_DRAFT, type GuestDraft } from '../addGuest/guestFormRules.ts';
import { useArrival } from '../layerHooks.ts';
import { CompanionsCard } from './AddingGuestsCompanions.tsx';
import { ContactCard, PrivateNote, WaysCard, WhoCard } from './AddingGuestsFormCards.tsx';
import { AddVerb } from './AddingGuestsFormParts.tsx';
import { Bar, Layer, LayerBody } from './AddingGuestsLayer.tsx';
import { NeedsCard } from './AddingGuestsNeeds.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** Add guest, for every demo that opens it. Its rules, states and words are in `addGuest/`. */
export function AddGuestForm({
  refused,
  covered,
  away,
  arrives,
  onCancel,
  onContacts,
  onPaste,
}: {
  /** Access to contacts was refused on an older Android: one person at a time. */
  refused: boolean;
  covered: boolean;
  away: boolean;
  arrives: boolean;
  onCancel: () => void;
  onContacts: () => void;
  onPaste: () => void;
}) {
  const { t } = useSpeech();
  const { layout, tell } = useShell();
  const beside = layout === 'landscape';
  const title = useArrival(covered || away);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const change = (next: Partial<GuestDraft>) => setDraft((was) => ({ ...was, ...next }));
  const elsewhere = (what: string) => tell(`${what} is not part of this demo.`);
  const card = { draft, onChange: change, onElsewhere: elsewhere };

  return (
    <Layer
      size="form"
      covered={covered}
      away={away}
      arrives={arrives}
      onEscape={onCancel}
      testID="demo.addingGuests.form"
    >
      <Bar
        title={t('guestList.addGuest')}
        titleRef={title}
        onCancel={onCancel}
        ruled={layout !== 'phone'}
        end={<AddVerb onPress={() => elsewhere(t('guestList.addGuest'))} />}
        testID="demo.addingGuests.form"
      />
      <LayerBody foot={tokens.space5xl} testID="demo.addingGuests.form.body">
        <View style={beside ? styles.columns : styles.stack}>
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            <WhoCard {...card} />
            <WaysCard refused={refused} onContacts={onContacts} onPaste={onPaste} />
            <ContactCard {...card} />
          </View>
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            <NeedsCard
              title={t('guestNeeds.needs')}
              needs={draft.needs}
              onNeeds={(needs) => change({ needs })}
              testID="demo.addingGuests.form"
            />
            <CompanionsCard onAdd={() => elsewhere(t('guestList.addCompanion'))} />
            <PrivateNote
              note={draft.needs.note}
              onNote={(note) => change({ needs: { ...draft.needs, note } })}
            />
          </View>
        </View>
      </LayerBody>
    </Layer>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 18 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 18 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  whole: { flexGrow: 0, width: '100%' },
  half: { flexGrow: 1, width: '48%' },
});
