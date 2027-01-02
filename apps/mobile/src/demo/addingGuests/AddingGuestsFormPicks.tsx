import { GUEST_GROUPS_MOST, GUEST_GROUP_NAME_MAXIMUM } from '@soirely/api-client';
import {
  LOCALES,
  type PickProblem,
  groupOptions,
  returnPick,
  shownProblem,
  typedProblem,
} from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { RadioMark } from '../../components/RadioMark.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { CountedGroup } from '../addGuest/guestGroups.ts';
import type { FormFields } from '../addGuest/useGuestForm.ts';
import { useArrival } from '../layerHooks.ts';
import { Hairline, Mark, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { FormPage } from './AddingGuestsFormPage.tsx';
import { type BodyHandle, DockedSheet, SmallSheet } from './AddingGuestsLayer.tsx';
import { Card, ErrorLine, UNWATCHED } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import type { Say } from './addingGuestsWords.ts';

function problemLine(t: Say, problem: PickProblem): string {
  if (problem === 'blank') return t('guestGroups.blank');
  if (problem === 'tooLong') return t('guestGroups.tooLong', { most: GUEST_GROUP_NAME_MAXIMUM });

  return t('guestGroups.limitApp', { most: GUEST_GROUPS_MOST });
}

/** The event's groups, chosen or typed as the app's own picker has them: a press picks and closes. */
export function GroupPicks({ form }: { form: FormFields }) {
  const { t } = useSpeech();
  const title = useArrival(false);
  const { groups, draft } = form;
  const [typed, setTyped] = useState('');
  const [returned, setReturned] = useState<PickProblem | null>(null);
  const box = useRef<ViewInstance>(null);
  const block = useRef<ViewInstance>(null);
  const body = useRef<BodyHandle>(null);
  const stacked = useStacked();
  const watch = useFocusedFieldWatch(block);
  const boxWatch = useFocusedFieldWatch(box);
  const options = groupOptions<CountedGroup>(groups, typed);
  const create = typedProblem(groups, typed) == null ? options.create : null;
  const problem = shownProblem(groups, typed, returned);
  const wrong = problem != null;
  const lead = draft.fullName.trim();
  useEffect(() => {
    if (stacked && wrong) body.current?.land([block.current], block.current);
  }, [stacked, wrong]);
  const pick = (group: string | null) => {
    form.pressed({ group });
    form.close();
  };
  const onReturn = () => {
    const picked = returnPick(groups, typed);
    if ('problem' in picked) setReturned(picked.problem);
    else if (picked.pick != null) pick('id' in picked.pick ? picked.pick.id : picked.pick.name);
  };

  return (
    <DockedSheet onEscape={form.close} testID="demo.addingGuests.group">
      <FormPage
        title={t('guestGroups.group')}
        titleRef={title}
        onCancel={form.close}
        handle={body}
        foot={tokens.space5xl}
        docked
        testID="demo.addingGuests.group"
      >
        <View style={styles.picks}>
          {lead !== '' && (
            <View style={styles.at}>
              <Wording size={15} line={1.4} ink={tokens.colorInkSecondary} accessible>
                {t('guestGroups.forWhom', { name: lead })}
              </Wording>
            </View>
          )}
          {/* A box of one line would cut its placeholder. */}
          {stacked && (
            <Wording size={15} weight="semibold">
              {t('guestGroups.chooseOrType')}
            </Wording>
          )}
          <View ref={block} {...watch} {...(stacked && UNWATCHED)} style={styles.typed}>
            <View ref={box} {...boxWatch} {...(!stacked && UNWATCHED)}>
              <TextField
                value={typed}
                wrong={wrong}
                onChangeText={(words) => {
                  setTyped(words);
                  setReturned(null);
                }}
                onSubmitEditing={onReturn}
                submitBehavior="submit"
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
                placeholder={stacked ? '' : t('guestGroups.chooseOrType')}
                placeholderTextColor={tokens.colorInkSecondary}
                accessibilityLabel={t('guestGroups.chooseOrType')}
                style={styles.box}
                testID="demo.addingGuests.group.typed"
              />
            </View>
            {problem != null && <ErrorLine words={problemLine(t, problem)} />}
          </View>
          <Card style={styles.list}>
            {typed.trim() === '' && (
              <Pick
                words={t('guestGroups.noGroup')}
                on={draft.group == null}
                onPress={() => pick(null)}
                testID="demo.addingGuests.group.none"
              />
            )}
            {options.groups.map((one, at) => (
              <View key={one.id}>
                {(at > 0 || typed.trim() === '') && <Hairline />}
                <Pick
                  words={one.name}
                  line={t('guestGroups.people', { count: one.people })}
                  on={draft.group === one.name}
                  onPress={() => pick(one.name)}
                  testID={`demo.addingGuests.group.${at + 1}`}
                />
              </View>
            ))}
            {create != null && (
              <View>
                {options.groups.length > 0 && <Hairline />}
                <Pick
                  words={t('guestGroups.createNamed', { name: create })}
                  line={t('guestGroups.newGroup')}
                  creates
                  on={false}
                  onPress={() => pick(create)}
                  testID="demo.addingGuests.group.create"
                />
              </View>
            )}
          </Card>
        </View>
      </FormPage>
    </DockedSheet>
  );
}

export function LanguagePicks({ form }: { form: FormFields }) {
  const { t } = useSpeech();
  const pick = (language: string | null) => {
    form.pressed({ language });
    form.close();
  };

  return (
    <SmallSheet
      title={t('language.label')}
      onClose={form.close}
      testID="demo.addingGuests.language"
    >
      <View style={styles.languages}>
        <Card style={styles.list}>
          {[{ code: null, nativeName: t('guestList.languageNotSet') }, ...LOCALES].map(
            ({ code, nativeName }, at) => (
              <View key={nativeName}>
                {at > 0 && <Hairline />}
                <Pick
                  words={nativeName}
                  on={form.draft.language === code}
                  onPress={() => pick(code)}
                  testID={`demo.addingGuests.language.${code ?? 'none'}`}
                />
              </View>
            ),
          )}
        </Card>
      </View>
    </SmallSheet>
  );
}

function Pick({
  words,
  line,
  on,
  creates = false,
  onPress,
  testID,
}: {
  words: string;
  line?: string;
  on: boolean;
  creates?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const plus = useMarkSize(20);
  const ink = creates ? tokens.colorAccent : tokens.colorInk;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.pick, pressed && styles.pressed]}
      accessibilityRole={creates ? 'button' : 'radio'}
      accessibilityLabel={line == null ? words : `${words}, ${line}`}
      {...(creates ? {} : { accessibilityState: { checked: on } })}
      testID={testID}
    >
      <View style={styles.grow}>
        <Wording size={17} weight={on || creates ? 'semibold' : 'regular'} ink={ink}>
          {words}
        </Wording>
        {line != null && (
          <Wording size={15} ink={tokens.colorInkSecondary} figures>
            {line}
          </Wording>
        )}
      </View>
      {creates ? (
        <Mark name="plus" size={plus} ink={tokens.colorAccent} weight={2.4} />
      ) : (
        <RadioMark on={on} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  picks: { gap: 12 },
  languages: { paddingTop: 4, paddingHorizontal: 20 },
  at: { paddingHorizontal: 4 },
  typed: { gap: 6 },
  box: { minHeight: 48 },
  list: { paddingHorizontal: 15, paddingVertical: 4 },
  pick: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
});
