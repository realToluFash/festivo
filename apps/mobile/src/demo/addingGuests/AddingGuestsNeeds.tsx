import { ACCESS_NEEDS, DIETS } from '@soirely/api-client';
import type { NeedsTyped } from '@soirely/domain';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import {
  ALLERGEN_COUNT,
  type NeedCode,
  type NeedsList,
  allergensShown,
  needPressed,
  notedWords,
} from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import { Helper } from '../coverEditor/CoverEditorKit.tsx';
import { Hairline, Words } from '../overviewStages/StageMarks.tsx';
import { Chip, FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { LinkButton } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

interface Section {
  list: NeedsList;
  id: string;
  title: string;
  hint: string;
  chips: readonly { code: NeedCode; words: string }[];
}

/** One person's needs: the guest's, and each companion's in their own sheet. */
export function NeedsCard({
  title,
  needs,
  onNeeds,
  testID,
}: {
  title: string;
  needs: NeedsTyped;
  onNeeds: (next: NeedsTyped) => void;
  testID: string;
}) {
  const { t } = useSpeech();
  const [all, setAll] = useState(false);
  const sections: readonly Section[] = [
    {
      list: 'allergies',
      id: 'allergy',
      title: t('guestNeeds.allergies'),
      hint: `${t('guestNeeds.allergiesHint')} ${formSays(t, 'allergiesFirst')}`,
      chips: allergensShown(needs.allergies, all).map((code) => ({
        code,
        words: t(`guestNeeds.allergen.${code}`),
      })),
    },
    {
      list: 'diet',
      id: 'diet',
      title: t('guestNeeds.diet'),
      hint: t('guestNeeds.dietHint'),
      chips: DIETS.map((code) => ({ code, words: t(`guestNeeds.dietName.${code}`) })),
    },
    {
      list: 'access',
      id: 'access',
      title: t('guestNeeds.access'),
      hint: t('guestNeeds.accessHint'),
      chips: ACCESS_NEEDS.map((code) => ({ code, words: t(`guestNeeds.accessName.${code}`) })),
    },
  ];

  return (
    <PlainCard>
      <FormHeading
        glyph="clipboard"
        title={title}
        end={
          <Words size={13} ink={tokens.colorInkSecondary} accessible>
            {notedWords(t, needs)}
          </Words>
        }
      />
      {sections.map((section, at) => (
        <View key={section.id}>
          {at > 0 && <Hairline />}
          <View style={[styles.needs, at === 0 && styles.needsFirst]}>
            <Words size={15} weight="semibold" accessible accessibilityRole="header">
              {section.title}
            </Words>
            <Helper>{section.hint}</Helper>
            <View style={styles.chips}>
              {section.chips.map(({ code, words }) => (
                <Chip
                  key={code}
                  words={words}
                  on={(needs[section.list] as readonly NeedCode[]).includes(code)}
                  onPress={() => onNeeds(needPressed(needs, section.list, code))}
                  testID={`${testID}.${section.id}.${code}`}
                />
              ))}
            </View>
            {section.id === 'allergy' && !all && (
              <LinkButton
                label={formSays(t, 'showAll', { count: ALLERGEN_COUNT })}
                glyph="down"
                style={styles.allOf}
                onPress={() => setAll(true)}
                testID={`${testID}.allergy.all`}
              />
            )}
          </View>
        </View>
      ))}
    </PlainCard>
  );
}

const styles = StyleSheet.create({
  needs: { gap: 3, paddingTop: 7, paddingBottom: 10 },
  needsFirst: { paddingTop: 14, paddingBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 5 },
  allOf: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
});
