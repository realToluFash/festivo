import type { TwoFactorFactor } from '@soirely/api-client';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Biometry } from '../../modules/passkey/index.ts';
import {
  type FactorRow,
  factorRows,
  passkeyChoice,
  TURN_OFF_BLOCK,
} from '../kit/passkeyFactors.ts';
import { codesLine, type SecurityRules } from '../kit/securityPage.ts';
import { tokens } from '../theme/tokens.ts';
import { LEAD_INSET, LineIcon } from './AccountCard.tsx';
import { PrimaryButton, QuietButton } from './Buttons.tsx';
import { FieldError } from './Field.tsx';
import { useReadOut } from './ReadOut.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import {
  FocusedScreen,
  Line,
  OpenRow,
  Row,
  RowList,
  Section,
  TextAction,
  TurningMark,
} from './Summary.tsx';
import { Text } from './Text.tsx';

/** What the system's sheet came to: the step moves on, goes back as after a cancel, or says why it did not. */
export type SheetOutcome = 'done' | 'closed' | { refused: string };

/** The Two-factor authentication card once on: each factor newest first, Recovery codes, then what can be added. */
export function PasskeyFactorsSection({
  factors,
  codesLeft,
  email,
  locale,
  rules,
  opened,
  error,
  turnOffError,
  errorAttempt,
  addPasskey,
  addApp,
  removeRef,
  turnOffRef,
  newCodesRef,
  addRef,
  onBlock,
  onToggle,
  onRemove,
  onTurnOff,
  onNewCodes,
  onAddPasskey,
  onAddApp,
}: {
  factors: readonly TwoFactorFactor[];
  codesLeft: number;
  email: string;
  locale: string;
  rules: SecurityRules;
  opened: string | null;
  error: string | null;
  /** What the server said to Turn off two-factor… at the card's end, which sits in no row. */
  turnOffError: string | null;
  errorAttempt?: unknown;
  addPasskey: boolean;
  addApp: boolean;
  removeRef: Ref<ViewInstance>;
  turnOffRef: Ref<ViewInstance>;
  newCodesRef: Ref<ViewInstance>;
  addRef: Ref<ViewInstance>;
  onBlock: (id: string, block: ViewInstance | null) => void;
  onToggle: (id: string) => void;
  onRemove: (row: FactorRow) => void;
  onTurnOff: (block: string) => void;
  onNewCodes: () => void;
  onAddPasskey: () => void;
  onAddApp: () => void;
}) {
  const { t } = useTranslation();
  const rows = factorRows(factors, locale, t);
  const turnOff = (block: string) =>
    rules.twoFactor != null ? (
      <TextAction
        label={t('twoFactorCard.turnOff')}
        off
        onPress={() => undefined}
        consequence={t('twoFactorCard.keptByRule', { organisation: rules.twoFactor })}
        testID="security.turnOff"
      />
    ) : (
      <TextAction
        ref={turnOffRef}
        label={t('twoFactorCard.turnOffAsks')}
        removes
        onPress={() => onTurnOff(block)}
        consequence={
          rows.length > 1
            ? t('passkey.turnOffNote', { email })
            : t('security.turnOffNote', { email })
        }
        accessibilityLabel={t('twoFactorCard.turnOff')}
        testID="security.turnOff"
      />
    );

  const opening = (id: string, title: string, line: string, icon: ReactNode, offer: ReactNode) => ({
    key: id,
    inset: LEAD_INSET,
    selected: opened === id,
    row: (
      <View ref={(block) => onBlock(id, block)} collapsable={false}>
        <OpenRow
          title={title}
          line={line}
          lead={icon}
          weight="semibold"
          lit
          open={opened === id}
          onToggle={() => onToggle(id)}
          accessibilityLabel={`${title}. ${line}`}
          testID={`security.${id}`}
        >
          {offer}
          {opened === id && error != null && <FieldError message={error} attempt={errorAttempt} />}
        </OpenRow>
      </View>
    ),
  });

  const adding = (id: string, label: string, onPress: () => void, ref?: Ref<ViewInstance>) => ({
    key: id,
    inset: LEAD_INSET,
    row: (
      <Row
        ref={ref}
        title={label}
        lead={<LineIcon name="plus" />}
        accent
        onPress={onPress}
        testID={`security.${id}`}
      />
    ),
  });

  return (
    <Section title={t('twoFactorCard.title')} foot={t('passkey.ownDevice')}>
      <RowList
        items={[
          ...rows.map((row) =>
            opening(
              row.id,
              row.title,
              row.line,
              <LineIcon name={row.kind === 'app' ? 'shield' : 'key'} />,
              row.removable ? (
                <TextAction
                  ref={opened === row.id ? removeRef : undefined}
                  label={t('passkey.remove')}
                  removes
                  onPress={() => onRemove(row)}
                  accessibilityLabel={t('passkey.removeLabel', {
                    factor: row.title,
                    line: row.line,
                  })}
                  testID={`security.${row.id}.remove`}
                />
              ) : (
                turnOff(row.id)
              ),
            ),
          ),
          opening(
            'codes',
            t('twoFactorCard.recoveryCodes'),
            codesLine(codesLeft, t),
            <LineIcon name="lock" />,
            <TextAction
              ref={newCodesRef}
              label={t('twoFactorCard.makeNewCodes')}
              onPress={onNewCodes}
              consequence={t('twoFactorCard.newWarningBody')}
              testID="security.newCodes"
            />,
          ),
          ...(addPasskey
            ? [adding('addPasskey', t('passkey.addPasskey'), onAddPasskey, addRef)]
            : []),
          ...(addApp ? [adding('addApp', t('passkey.addApp'), onAddApp)] : []),
          ...(rows.length > 1
            ? [
                {
                  key: TURN_OFF_BLOCK,
                  inset: 0,
                  row: (
                    <View
                      ref={(block) => onBlock(TURN_OFF_BLOCK, block)}
                      collapsable={false}
                      style={styles.turnOff}
                    >
                      {turnOff(TURN_OFF_BLOCK)}
                      {turnOffError != null && (
                        <FieldError message={turnOffError} attempt={errorAttempt} />
                      )}
                    </View>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Section>
  );
}

function Waiting() {
  const { t } = useTranslation();
  useReadOut(t('passkey.waiting'));

  return (
    <View style={styles.waiting} accessible>
      <TurningMark side={16} />
      <Text size={15} weight="medium" style={styles.secondary}>
        {t('passkey.waiting')}
      </Text>
    </View>
  );
}

export type PasskeyMode = 'choose' | 'add' | 'proof';

/** Turn on two-factor's choice, Add a passkey, and a step that takes a passkey, each over the system's sheet. */
export function PasskeyScreen({
  open,
  mode,
  biometry,
  title,
  lead,
  startSheet,
  opener,
  onSheet,
  onCancel,
  onApp,
  onCodeInstead,
}: {
  open: boolean;
  mode: PasskeyMode;
  biometry: Biometry;
  /** The proof step's title, Confirm it's you or Use your passkey. */
  title?: string | undefined;
  /** What the proof step is for, under its title. */
  lead?: string | undefined;
  /** The sheet opens as the screen does, for Add a passkey and a step that takes a passkey. */
  startSheet: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  /** Opens the system's sheet and does what its answer allows; resolves once that is settled. */
  onSheet: () => Promise<SheetOutcome>;
  onCancel: () => void;
  onApp?: () => void;
  onCodeInstead?: () => void;
}) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const started = useRef(false);
  const choice = passkeyChoice(biometry, t);

  function openSheet(): void {
    if (sheet) return;
    setRefused(null);
    setSheet(true);
    void onSheet().then((outcome) => {
      setSheet(false);
      if (typeof outcome === 'object') setRefused(outcome.refused);
      else if (outcome === 'closed' && mode === 'add') onCancel();
    });
  }

  useEffect(() => {
    if (!open || !startSheet || started.current) return;
    started.current = true;
    openSheet();
    // Once, as the screen opens: after a cancel the sheet waits for Use a passkey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (mode === 'choose')
    return (
      <FocusedScreen
        open={open}
        title={t('twoFactorCard.turnOn')}
        verb={null}
        onCancel={onCancel}
        cancelTestID="security.choose.cancel"
        opener={opener}
        testID="security.choose.screen"
      >
        <Line text={t('passkey.choiceLine')} />
        <RowList
          items={[
            {
              key: 'passkey',
              inset: LEAD_INSET,
              row: (
                <Row
                  title={choice.title}
                  line={choice.line}
                  lead={<LineIcon name="key" />}
                  opens={!sheet}
                  trail={sheet ? <TurningMark side={16} /> : undefined}
                  off={sheet}
                  onPress={openSheet}
                  testID="security.choose.passkey"
                />
              ),
            },
            {
              key: 'app',
              inset: LEAD_INSET,
              row: (
                <Row
                  title={t('passkey.useApp')}
                  line={t('passkey.useAppLine')}
                  lead={<LineIcon name="shield" />}
                  opens
                  off={sheet}
                  onPress={() => onApp?.()}
                  testID="security.choose.app"
                />
              ),
            },
          ]}
        />
        {sheet && <Waiting />}
        {refused != null && <FieldError message={refused} />}
      </FocusedScreen>
    );

  if (mode === 'add')
    return (
      <FocusedScreen
        open={open}
        title={t('passkey.addPasskey')}
        verb={null}
        onCancel={onCancel}
        cancelTestID="security.add.cancel"
        opener={opener}
        testID="security.add.screen"
      >
        <Line text={t('passkey.makeLine')} />
        {sheet && <Waiting />}
        {refused != null && <FieldError message={refused} />}
      </FocusedScreen>
    );

  return (
    <FocusedScreen
      open={open}
      title={title ?? t('waysCard.proveTitle')}
      verb={null}
      onCancel={onCancel}
      cancelTestID="security.passkey.cancel"
      opener={opener}
      testID="security.passkey.screen"
    >
      {lead != null && <Line text={lead} />}
      {sheet && <Waiting />}
      {refused != null && <FieldError message={refused} />}
      <View style={styles.ways}>
        <PrimaryButton
          label={t('passkey.use')}
          off={sheet}
          onPress={openSheet}
          testID="security.passkey.again"
        />
        {onCodeInstead != null && (
          <QuietButton
            label={t('passkey.useCode')}
            onPress={onCodeInstead}
            testID="security.passkey.code"
          />
        )}
      </View>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: 44,
  },
  ways: { gap: tokens.spaceXs, alignItems: 'stretch' },
  turnOff: { paddingVertical: tokens.spaceXs },
});
