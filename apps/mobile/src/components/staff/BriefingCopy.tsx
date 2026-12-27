import { ApiError, type StaffEntry } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { clockAt } from '../../kit/myNight.ts';
import { copies, offersMark } from '../../kit/staffBriefing.ts';
import { tokens } from '../../theme/tokens.ts';
import { QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Field, TextField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { readOut } from '../ReadOut.tsx';
import { Text } from '../Text.tsx';
import { type Held, copyDelivered } from './copyLink.ts';
import { LinkMark } from './StaffParts.tsx';

export type BriefingCopy = {
  busy: string | null;
  missed: string | null;
  held: (Held & { id: string }) | null;
  over: boolean;
  copy: (entry: StaffEntry) => Promise<void>;
  mark: (entry: StaffEntry) => Promise<void>;
};

function say(words: string): void {
  readOut(words, { interrupts: true });
}

function isConcluded(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'event_concluded';
}

/** Copy link and Mark as sent on the tablet's briefing (sc-95654), one state for the roster's changed rows and Copy a person's link, as the demo shares it. */
export function useBriefingCopy(
  eventId: string,
  onEntry: (entry: StaffEntry) => void,
): BriefingCopy {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  const [held, setHeld] = useState<(Held & { id: string }) | null>(null);
  const [over, setOver] = useState(false);

  function alreadyOver(): void {
    setOver(true);
    say(t('eventEnd.alreadyOver'));
  }

  async function copy(entry: StaffEntry): Promise<void> {
    if (busy != null) return;
    setBusy(entry.id);
    setMissed(null);
    if (held?.id === entry.id) setHeld(null);
    let answer;
    try {
      answer = await api.copyBriefingLink(eventId, entry.id);
    } catch (error) {
      setBusy(null);
      if (isConcluded(error)) return alreadyOver();
      setMissed(entry.id);
      say(t('staffLink.notIssued'));
      return;
    }
    const outcome = await copyDelivered(t, answer);
    setBusy(null);
    onEntry(outcome.staff);
    if (outcome.held != null) setHeld({ id: entry.id, ...outcome.held });
    say(outcome.said);
  }

  async function mark(entry: StaffEntry): Promise<void> {
    if (busy != null) return;
    setMissed(null);
    setBusy(entry.id);
    try {
      onEntry(await api.markBriefingSent(eventId, entry.id));
      if (held?.id === entry.id) setHeld(null);
      say(t('staffLink.marked', { name: entry.fullName }));
    } catch (error) {
      if (isConcluded(error)) alreadyOver();
      else {
        setMissed(entry.id);
        say(t('staffLink.notIssued'));
      }
    } finally {
      setBusy(null);
    }
  }

  return { busy, missed, held, over, copy, mark };
}

/** Whether a person's own Copy link shows: staff.manage on an event not yet over, and a number to send to. */
export function offersCopy(one: StaffEntry, acts: boolean, state: BriefingCopy): boolean {
  return acts && !state.over && copies(one, true);
}

type CopyTrail = { marked: boolean; words: string };

export function copyTrail(
  t: TFunction,
  copied: StaffEntry['briefingCopy'],
  locale: string,
): CopyTrail | null {
  if (copied == null) return null;

  return {
    marked: copied.marked,
    words: t(copied.marked ? 'staffLink.trailSent' : 'staffLink.trailCopied', {
      name: copied.by ?? '',
      time: clockAt(copied.at, locale),
    }),
  };
}

export function CopiedTrail({ trail, accessible }: { trail: CopyTrail; accessible?: boolean }) {
  return (
    <View style={styles.inline}>
      <LinkMark link={trail.marked ? 'sent' : 'copied'} side={14} />
      <Text size={14} accessible={accessible} style={[styles.secondary, styles.shrink]}>
        {trail.words}
      </Text>
    </View>
  );
}

/** What a copy or a mark left on this person's row: the link not issued, or the link the clipboard refused, held to copy by hand. */
export function CopyOutcomeLines({ one, state }: { one: StaffEntry; state: BriefingCopy }) {
  const { t } = useTranslation();
  const heldHere = state.held?.id === one.id ? state.held : null;

  return (
    <>
      {state.missed === one.id && (
        <View style={styles.line}>
          <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
          <Text size={15} weight="semibold" style={styles.broken}>
            {t('staffLink.notIssued')}
          </Text>
        </View>
      )}
      {heldHere != null && (
        <View style={styles.held} testID={`briefing.held.${one.id}`}>
          <View style={styles.line}>
            <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
            <Text size={15} weight="semibold" style={styles.broken}>
              {t('staffLink.refused')}
            </Text>
          </View>
          <Field label={heldHere.label}>
            <TextField
              value={heldHere.url}
              editable={false}
              accessibilityLabel={heldHere.label}
              selectTextOnFocus
              testID={`briefing.held.field.${one.id}`}
            />
          </Field>
        </View>
      )}
    </>
  );
}

/** A person's own Copy link, and Mark as sent once a copy is waiting on it. */
export function CopyActs({
  one,
  state,
  copyTestID,
  markTestID,
}: {
  one: StaffEntry;
  state: BriefingCopy;
  copyTestID: string;
  markTestID: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.acts}>
      <SecondaryButton
        label={t('staffLink.copy')}
        accessibilityLabel={t('briefing.copyFor', { name: one.fullName })}
        off={state.busy === one.id}
        onPress={() => void state.copy(one)}
        paired
        testID={copyTestID}
      />
      {offersMark(one) && (
        <QuietButton
          label={t('staffLink.markSent')}
          accessibilityLabel={t('briefing.markFor', { name: one.fullName })}
          onPress={() => void state.mark(one)}
          testID={markTestID}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBrokenText, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm, alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceXs,
  },
  held: { gap: tokens.spaceSm },
});
