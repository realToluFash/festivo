import { MOST_COMPANIONS } from '@soirely/domain';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  type CompanionDraft,
  chipsOf,
  companionWords,
  fieldLabel,
} from '../addGuest/guestFormRules.ts';
import { removedLine } from '../addGuest/guestFormWords.ts';
import { useGuestForm } from '../addGuest/useGuestForm.ts';
import { CompanionSheet } from '../addingGuests/AddingGuestsCompanion.tsx';
import { NeedChips, chipsSaid } from '../addingGuests/AddingGuestsCompanions.tsx';
import { FormAsk } from '../addingGuests/AddingGuestsFormAsk.tsx';
import { FormHeading } from '../addingGuests/AddingGuestsFormParts.tsx';
import { SpeechProvider, useSpeech } from '../addingGuests/AddingGuestsSpeech.tsx';
import { useReturns } from '../addingGuests/useReturns.ts';
import { Behind } from '../Behind.tsx';
import { listWords } from '../editPart/partWords.ts';
import { Chevron, useStacked } from '../overviewStages/StageMarks.tsx';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { formStart } from './companionSample.ts';
import { ListPage } from './ListPage.tsx';
import { RepeatingList } from './RepeatingList.tsx';
import { type ListState, settled } from './repeatingListRules.ts';
import { useListScroll } from './useListScroll.ts';

const NOBODY = [] as const;
const nothing = () => {};

export function CompanionsPage({ state, language }: { state: ListState; language: Language }) {
  return (
    <SpeechProvider language={language}>
      <Companions state={state} />
    </SpeechProvider>
  );
}

function Companions({ state }: { state: ListState }) {
  const { t, language } = useSpeech();
  const stacked = useStacked();
  const scroll = useListScroll();
  const add = useRef<ViewInstance>(null);
  const rows = useRef(new Map<number, ViewInstance>());
  const [said, setSaid] = useState<string | null>(null);
  const [start] = useState(() => formStart(state));
  const form = useGuestForm({
    start,
    event: '',
    guests: NOBODY,
    unasked: () => 'saved',
    onAdded: nothing,
    onLeft: nothing,
  });
  const { companion, over, draft } = form;
  const { items } = draft.companions;
  const { onFrom } = useReturns(companion != null);
  useSystemBack(companion != null, form.back);

  const open = ({ key }: CompanionDraft, at: number) => {
    onFrom(rows.current.get(key) ?? null);
    form.openCompanion(at);
  };
  const wordsAt = (at: number) => companionWords(t, draft.fullName, items, at);
  const noted = ({ needs }: CompanionDraft) =>
    [...chipsOf(t, needs).map(({ words }) => words), needs.note.trim()]
      .filter((words) => words !== '')
      .join(', ') || 'no needs';
  const inWords = () =>
    items.map((one, at) => `${wordsAt(at).shown} (${noted(one)})`).join(' · ') || 'no companions';

  return (
    <View style={styles.fill}>
      <Behind covered={companion != null} style={styles.fill}>
        <ListPage
          form="Add guest"
          field={{ label: fieldLabel(t, 'fullName'), value: draft.fullName }}
          scroll={scroll}
          draft={said ?? `In the draft: ${inWords()}`}
          onSave={() => {
            form.typed({ companions: settled(draft.companions) });
            setSaid(`Saved, as the form would send it: ${inWords()}. Undo has ended.`);
          }}
        >
          <RepeatingList
            heading={<FormHeading glyph="users" title={t('guestList.companionsTitle')} />}
            draft={draft.companions}
            onDraft={(companions) => form.typed({ companions })}
            nameOf={(_one, at) => wordsAt(at).shown}
            removeLabel={(_one, at) => wordsAt(at).remove}
            removedWords={(one) => removedLine(t, one.name)}
            addLabel={t('guestList.addCompanion')}
            onAdd={() => {
              onFrom(add.current);
              form.openCompanion(null);
            }}
            most={MOST_COMPANIONS}
            mostWords={t('guestList.mostCompanions', { most: MOST_COMPANIONS })}
            words={listWords(speechIn(language))}
            fieldAt={0}
            centred
            lastRef={add}
            renderUnder={(one, at) => {
              const chips = chipsOf(t, one.needs);
              if (!stacked || chips.length === 0) return null;

              return (
                <Pressable
                  accessible={false}
                  focusable={false}
                  onPress={() => open(one, at)}
                  style={styles.chipsUnder}
                  testID={`demo.repeatingList.companion.${at}.chipsUnder`}
                >
                  <NeedChips chips={chips} />
                </Pressable>
              );
            }}
            renderItem={(one, at) => {
              const { shown, named } = wordsAt(at);
              const chips = chipsOf(t, one.needs);

              return (
                <Pressable
                  ref={(view) => {
                    if (view == null) rows.current.delete(one.key);
                    else rows.current.set(one.key, view);
                  }}
                  onPress={() => open(one, at)}
                  style={({ pressed }) => [styles.person, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={chipsSaid(shown, chips)}
                  testID={`demo.repeatingList.companion.${at}`}
                >
                  <View style={styles.name}>
                    <Wording size={17} ink={named ? tokens.colorInk : tokens.colorInkSecondary}>
                      {shown}
                    </Wording>
                    {!stacked && <NeedChips chips={chips} />}
                  </View>
                  <Chevron />
                </Pressable>
              );
            }}
            testID="demo.repeatingList.companions"
          />
        </ListPage>
      </Behind>
      {companion != null && (
        <CompanionSheet
          form={form}
          edit={companion.edit}
          ask={
            over === 'companionDiscard' ? <FormAsk form={form} over={over} onFrom={onFrom} /> : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  person: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  chipsUnder: { paddingTop: tokens.spaceXs },
  name: { flex: 1, minWidth: 0, gap: tokens.spaceXs },
  pressed: { opacity: tokens.opacityPressed },
});
