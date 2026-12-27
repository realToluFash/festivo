import { typedNameMatches } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Field, FieldError, TextField, focusChecked } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { PasswordField } from '../../components/PasswordField.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import {
  ChoiceRow,
  FocusedScreen,
  Line,
  RowList,
  SectionHead,
  TextAction,
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { CANDIDATES, DELETE_COUNTS, restoreDeadline } from '../settings/OrganisationModel.ts';
import { W } from './deleteAccountModel.ts';
import { RETRY_MS } from './useDeletion.ts';

type Opener = RefObject<ScreenReaderTarget | null>;

/** sc-68's Delete organisation, with what a restore needs for somebody who is the only owner (sc-206806). */
export function OnlyOwnerDelete({
  open,
  organisation,
  goes,
  mistyped = null,
  uncounted = false,
  opener,
  onClose,
  onDeleted,
}: {
  open: boolean;
  organisation: string;
  /** What goes with it, counted; the demo's own organisation otherwise. */
  goes?: string;
  mistyped?: string | null;
  /** The counts did not load; the restore warning stays. */
  uncounted?: boolean;
  opener: Opener;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const typed = useRef(mistyped ?? '');
  const input = useRef<TextInputInstance>(null);
  const mismatch = t('ownership.deleteMismatch', { organisation });
  const [says, setSays] = useState<string | null>(mistyped == null ? null : mismatch);
  const [tries, setTries] = useState(0);
  const [held, setHeld] = useState<'counted' | 'counting' | 'uncounted'>(
    uncounted ? 'uncounted' : 'counted',
  );
  const counts =
    goes ??
    t('ownership.deleteCounts', {
      events: t('ownership.events', { count: DELETE_COUNTS.events }),
      guests: t('ownership.guests', { count: DELETE_COUNTS.guests }),
      members: t('ownership.members', { count: DELETE_COUNTS.members }),
    });
  const [closes] = useState(() => restoreDeadline(new Date(), currentLocale()));

  useEffect(() => {
    if (held !== 'counting') return;
    const timer = setTimeout(() => setHeld('counted'), RETRY_MS);

    return () => clearTimeout(timer);
  }, [held]);

  function remove(): void {
    if (typedNameMatches(typed.current, organisation)) {
      onDeleted();
      return;
    }
    setSays(mismatch);
    setTries((count) => count + 1);
    focusChecked(input);
  }

  return (
    <FocusedScreen
      open={open}
      title={t('ownership.deleteScreenTitle', { organisation })}
      verb={{
        label: t('ownership.deleteVerb'),
        on: true,
        removes: true,
        onPress: remove,
        testID: 'delete.organisation.send',
      }}
      onCancel={onClose}
      cancelTestID="delete.organisation.cancel"
      opener={opener}
      testID="delete.organisation"
    >
      <View>
        <SectionHead title={t('ownership.deleteWarningTitle')} />
        {held === 'counted' && (
          <Line text={`${counts} ${t('ownership.deleteWindow', { deadline: closes })}`} />
        )}
        {held === 'counting' && <Line text={t('ownership.deleteLoading')} />}
        {held === 'uncounted' && (
          <>
            <View style={styles.uncounted} testID="delete.organisation.uncounted">
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Glyph name="alert" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
              </View>
              <Text size={15} weight="medium" style={styles.grow}>
                {t('ownership.deleteUncounted')}
              </Text>
            </View>
            <TextAction
              label={t('ownership.deleteRetry')}
              onPress={() => setHeld('counting')}
              testID="delete.organisation.retry"
            />
          </>
        )}
      </View>
      <Line quiet={false} text={`${W.restore} ${W.restoreOnly}`} />
      <Field
        label={t('ownership.deleteType', { organisation })}
        error={says}
        errorAttempt={tries}
        help={t('ownership.deleteExactly')}
      >
        <TextField
          ref={input}
          defaultValue={mistyped ?? ''}
          onChangeText={(text) => {
            typed.current = text;
            if (typedNameMatches(text, organisation)) setSays(null);
          }}
          wrong={says != null}
          autoCapitalize="words"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          onSubmitEditing={remove}
          submitBehavior="submit"
          accessibilityLabel={t('ownership.deleteType', { organisation })}
          testID="delete.organisation.name"
        />
      </Field>
    </FocusedScreen>
  );
}

/** sc-68's Transfer ownership on sample members, opened over Delete your account. */
export function TransferFirst({
  open,
  organisation,
  opener,
  onClose,
  onTransferred,
}: {
  open: boolean;
  organisation: string;
  opener: Opener;
  onClose: () => void;
  onTransferred: () => void;
}) {
  const { t } = useTranslation();
  const password = useRef('');
  const input = useRef<TextInputInstance>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [says, setSays] = useState<{ owner: string | null; password: string | null }>({
    owner: null,
    password: null,
  });
  const [tries, setTries] = useState(0);

  function send(): void {
    const next = {
      owner: picked == null ? t('ownership.ownerBlank') : null,
      password: password.current === '' ? t('ownership.passwordBlank') : null,
    };
    if (next.owner == null && next.password == null) {
      onTransferred();
      return;
    }
    setSays(next);
    setTries((count) => count + 1);
    if (next.owner == null) focusChecked(input);
  }

  return (
    <FocusedScreen
      open={open}
      title={t('ownership.transfer')}
      verb={{
        label: t('ownership.transferVerb'),
        on: true,
        onPress: send,
        testID: 'delete.transfer.send',
      }}
      onCancel={onClose}
      cancelTestID="delete.transfer.cancel"
      opener={opener}
      testID="delete.transfer"
    >
      <Line text={t('ownership.transferBody', { organisation })} />
      <View>
        <SectionHead title={t('ownership.newOwner')} />
        {says.owner != null && <FieldError message={says.owner} answer={tries} />}
        <View accessibilityRole="radiogroup">
          <RowList
            items={CANDIDATES.map((member) => ({
              key: member.initials,
              row: (
                <ChoiceRow
                  title={member.name}
                  line={member.role}
                  on={member.initials === picked}
                  onPress={() => {
                    setPicked(member.initials);
                    setSays({ ...says, owner: null });
                  }}
                  testID={`delete.transfer.${member.initials}`}
                />
              ),
            }))}
          />
        </View>
      </View>
      <Field
        label={t('ownership.password')}
        error={says.password}
        errorAttempt={tries}
        help={t('ownership.passwordWhy', { organisation })}
      >
        <PasswordField
          ref={input}
          onChangeText={(text) => {
            password.current = text;
            if (says.password != null) setSays({ ...says, password: null });
          }}
          wrong={says.password != null}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={send}
          submitBehavior="submit"
          accessibilityLabel={t('ownership.password')}
          testID="delete.transfer.password"
        />
      </Field>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  uncounted: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0, lineHeight: 15 * 1.45 },
});
