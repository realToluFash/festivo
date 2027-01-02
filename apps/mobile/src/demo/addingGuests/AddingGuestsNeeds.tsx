import { ACCESS_NEEDS, DIETS, NEED_OTHER_MAXIMUM } from '@soirely/api-client';
import type { NeedsTyped } from '@soirely/domain';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import {
  ALLERGEN_COUNT,
  type FormField,
  type NeedCode,
  type NeedsList,
  allergensShown,
  counterWords,
  needPressed,
  notedWords,
} from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { Marked } from '../addGuest/useShownErrors.ts';
import { Helper } from '../coverEditor/CoverEditorKit.tsx';
import { useOtherCursor } from '../guests/useOtherCursor.ts';
import { Hairline, Words } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { Chip, FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { Box, Labelled, LinkButton } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { useGuidance } from './AddingGuestsTip.tsx';

type OtherField = 'otherAllergy' | 'otherDiet' | 'otherAccess';

interface SectionProps {
  list: NeedsList;
  id: string;
  title: string;
  hint: string;
  chips: readonly { code: NeedCode; words: string }[];
  other: { field: OtherField; label: string };
}

interface NeedsProps {
  needs: NeedsTyped;
  marked: Marked;
  onPressed: (next: NeedsTyped) => void;
  onTyped: (next: NeedsTyped) => void;
  onLeft: (field: FormField) => void;
  under?: (list: NeedsList) => ReactNode;
  testID: string;
}

/** One person's needs: the guest's, and each companion's in their own sheet. */
export function NeedsCard({
  title,
  startsAll = false,
  ...person
}: NeedsProps & { title: string; startsAll?: boolean }) {
  const { t } = useSpeech();
  const { needs, marked, testID } = person;
  const [all, setAll] = useState(startsAll);

  return (
    <PlainCard cardRef={marked.cards.needs} rows>
      <FormHeading
        glyph="clipboard"
        title={title}
        end={
          <Words size={13} ink={tokens.colorInkSecondary} accessible>
            {notedWords(t, needs)}
          </Words>
        }
      />
      <Section
        {...person}
        list="allergies"
        id="allergy"
        title={t('guestNeeds.allergies')}
        hint={`${t('guestNeeds.allergiesHint')} ${formSays(t, 'allergiesFirst')}`}
        chips={allergensShown(needs.allergies, all).map((code) => ({
          code,
          words: t(`guestNeeds.allergen.${code}`),
        }))}
        other={{ field: 'otherAllergy', label: t('guestNeeds.whichAllergy') }}
      >
        <LinkButton
          label={all ? formSays(t, 'showFewer') : formSays(t, 'showAll', { count: ALLERGEN_COUNT })}
          glyph={all ? 'up' : 'down'}
          style={styles.allOf}
          onPress={() => setAll(!all)}
          testID={`${testID}.allergy.all`}
        />
      </Section>
      <Hairline />
      <Section
        {...person}
        list="diet"
        id="diet"
        title={t('guestNeeds.diet')}
        hint={t('guestNeeds.dietHint')}
        chips={DIETS.map((code) => ({ code, words: t(`guestNeeds.dietName.${code}`) }))}
        other={{ field: 'otherDiet', label: t('guestNeeds.whichDiet') }}
      />
      <Hairline />
      <Section
        {...person}
        list="access"
        id="access"
        title={t('guestNeeds.access')}
        hint={t('guestNeeds.accessHint')}
        chips={ACCESS_NEEDS.map((code) => ({ code, words: t(`guestNeeds.accessName.${code}`) }))}
        other={{ field: 'otherAccess', label: t('guestNeeds.whatElse') }}
      />
    </PlainCard>
  );
}

function Section({
  list,
  id,
  title,
  hint,
  chips,
  other: { field, label },
  children,
  needs,
  marked,
  onPressed,
  onTyped,
  onLeft,
  under,
  testID,
}: SectionProps & NeedsProps & { children?: ReactNode }) {
  const { t } = useSpeech();
  const ticked: readonly NeedCode[] = needs[list];
  const asks = ticked.includes('other');
  const press = useOtherCursor<NeedCode>(asks, marked.refs[field], (code) =>
    onPressed(needPressed(needs, list, code)),
  );
  const error = marked.lineOf(field);
  const guided = useGuidance({ words: hint, of: title, testID: `${testID}.${id}.tip` });
  const [row, setRow] = useState(0);
  const below = under?.(list);

  return (
    <View style={[styles.needs, id === 'allergy' && styles.needsFirst]}>
      <View style={styles.title}>
        <Wording size={15} weight="semibold" accessible heading style={styles.titleWords}>
          {title}
        </Wording>
        {guided.mark}
      </View>
      {guided.help != null && <Helper whole>{guided.help}</Helper>}
      {guided.tip}
      <View style={styles.chips} onLayout={(event) => setRow(event.nativeEvent.layout.width)}>
        {chips.map(({ code, words }) => (
          <Chip
            key={code}
            words={words}
            on={ticked.includes(code)}
            allergy={list === 'allergies'}
            row={row}
            onPress={() => press(code)}
            testID={`${testID}.${id}.${code}`}
          />
        ))}
      </View>
      {children}
      {asks && (
        <View style={styles.other}>
          <Labelled
            label={label}
            required
            blockRef={marked.blocks[field]}
            error={error}
            typed={needs[field]}
            counter={counterWords(t, needs[field], NEED_OTHER_MAXIMUM)}
          >
            <Box
              label={label}
              required
              value={needs[field]}
              error={error}
              fieldRef={marked.refs[field]}
              onChangeText={(typed) => onTyped({ ...needs, [field]: typed })}
              onBlur={() => onLeft(field)}
              testID={`${testID}.${id}.which`}
            />
          </Labelled>
        </View>
      )}
      {below != null && <View style={styles.below}>{below}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  needs: { gap: 4, paddingTop: 8, paddingBottom: 6 },
  needsFirst: { paddingTop: 14 },
  below: { paddingBottom: 8 },
  title: { flexDirection: 'row', alignItems: 'center', columnGap: 8 },
  titleWords: { flexShrink: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  allOf: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  other: { paddingTop: 10, paddingBottom: 12 },
});
