import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { type AnswerButton, type InvitationRow, NO_ORG_IDS } from '../kit/noOrgInvitations.ts';
import { sendingName } from '../kit/readOut.ts';
import { tokens } from '../theme/tokens.ts';
import { Initials } from './Initials.tsx';
import { Notice } from './Notice.tsx';
import { useSendingWords } from './ReadOut.tsx';
import { Pill } from './SettingsParts.tsx';
import { Text } from './Text.tsx';

const TILE = 48;

/** Invitations, in place of the way on: the rows with a hairline between (sc-75471). */
export function NoOrgInvitationList({ children }: { children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <View testID={NO_ORG_IDS.list}>
      <Text size={14} weight="semibold" muted accessibilityRole="header" style={styles.heading}>
        {t('invitations.heading')}
      </Text>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

/** One invitation waiting: its dashed tile, its lines, and the switcher's own answers under them. A refusal or a failed answer is `said`, in the switcher's words; `answer` is what the last tap came to, so its notice is read out or takes focus as in the switcher. */
export function NoOrgInvitationRow({
  id,
  organisation,
  role,
  line,
  until,
  note,
  declined,
  row,
  said,
  answer,
  onAnswer,
  onOpen,
}: {
  id: string;
  organisation: string;
  role: string;
  line: string;
  until: string;
  note: string;
  declined: string;
  row: InvitationRow;
  said?: ReactNode;
  answer?: unknown;
  /** `sendingSaid` is awaited before the answer takes the buttons away (sc-166076). */
  onAnswer: (yes: boolean, sendingSaid: () => Promise<void>) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const pressed =
    row.kind !== 'answers'
      ? null
      : row.accept.busy
        ? row.accept
        : row.decline.busy
          ? row.decline
          : null;
  const sendingSaid = useSendingWords(pressed == null ? undefined : t(pressed.busyLabel));
  const named = (button: AnswerButton) =>
    sendingName(
      Platform.OS,
      t(button.accessibilityLabel, { organisation }),
      button.busy ? t(button.busyLabel) : undefined,
    );

  return (
    <View style={styles.row} testID={NO_ORG_IDS.row(id)}>
      <View
        style={styles.tile}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Initials name={organisation} size={20} weight="bold" style={styles.secondary} />
      </View>
      <View style={styles.words}>
        <Text size={16} weight="bold" style={styles.name}>
          {organisation}
        </Text>
        <View style={styles.lines}>
          <Text size={14} weight="medium" muted style={styles.line}>
            {line}
          </Text>
          <Text size={14} weight="medium" muted style={[styles.line, styles.figures]}>
            {until}
          </Text>
        </View>
        {row.kind === 'joined' ? (
          <View style={styles.under}>
            <Notice
              tone="done"
              mark={tokens.marks.done.glyph}
              body={t('invitations.joined', { organisation, role })}
              answer={answer}
              takesFocus
            />
            <View style={styles.open}>
              <Pill
                label={t('invitations.open', { organisation })}
                full={false}
                height={tokens.sizeHit}
                onPress={onOpen}
                testID={NO_ORG_IDS.open(id)}
              />
            </View>
          </View>
        ) : row.kind === 'declined' ? (
          <View style={styles.under}>
            <Notice tone="quiet" mark="–" body={declined} answer={answer} takesFocus />
          </View>
        ) : row.kind === 'refused' ? (
          <View style={styles.under}>{said}</View>
        ) : (
          <View style={styles.under}>
            {said != null && <View style={styles.said}>{said}</View>}
            <View style={styles.answers}>
              <Pill
                label={t(row.accept.label)}
                busyLabel={t(row.accept.busyLabel)}
                accessibilityLabel={named(row.accept)}
                kind={row.accept.off ? 'off' : 'primary'}
                busy={row.accept.busy}
                full={false}
                height={tokens.sizeHit}
                onPress={() => !row.accept.off && onAnswer(true, sendingSaid)}
                testID={NO_ORG_IDS.accept(id)}
              />
              <Pill
                label={t(row.decline.label)}
                busyLabel={t(row.decline.busyLabel)}
                accessibilityLabel={named(row.decline)}
                kind={row.decline.off ? 'off' : 'secondary'}
                busy={row.decline.busy}
                full={false}
                height={tokens.sizeHit}
                onPress={() => !row.decline.off && onAnswer(false, sendingSaid)}
                testID={NO_ORG_IDS.decline(id)}
              />
            </View>
            <Text size={13} weight="medium" muted style={styles.note}>
              {note}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { lineHeight: 14 * 1.4, marginBottom: tokens.spaceSm },
  list: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  row: {
    flexDirection: 'row',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  tile: {
    width: TILE,
    height: TILE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TILE / 3,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  secondary: { color: tokens.colorInkSecondary },
  words: { flex: 1, minWidth: 0 },
  name: { lineHeight: 16 * 1.3 },
  lines: { marginTop: tokens.spaceXs, gap: tokens.spaceHair },
  line: { lineHeight: 14 * 1.4 },
  figures: { fontVariant: ['tabular-nums'] },
  under: { marginTop: tokens.spaceMd },
  said: { marginBottom: tokens.spaceMd },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  open: { marginTop: tokens.spaceMd, alignItems: 'flex-start' },
  note: { marginTop: tokens.spaceSm, lineHeight: 13 * 1.4 },
});
