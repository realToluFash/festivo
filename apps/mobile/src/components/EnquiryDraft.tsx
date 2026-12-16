import { ApiError } from '@soirely/api-client';
import {
  type DraftAllowance,
  type DraftField,
  type DraftSource,
  type DraftState,
  type DraftValues,
  draftAccepted,
  draftCallToName,
  draftCost,
  draftDelivered,
  draftDismissed,
  draftEdited,
  draftFailed,
  draftFor,
  draftProposalOf,
  draftSpent,
  draftStarted,
  draftStillProposed,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { currentLocale } from '../i18n/index.ts';
import { noteWhen } from '../kit/enquiries.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { SheetLayer } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Pill } from './SettingsParts.tsx';
import type { AskProps } from './Summary.tsx';
import { TextAction, TurningMark } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

export const DRAFT_CONTEXT = 'enquiry_event';
export const DRAFT_TIMEOUT_MS = 30_000;

/** sc-31233 in the app: Draft with the assistant on New event from an enquiry, each proposal under its field until it is accepted, dismissed or changed. */
export function useEnquiryDraft({
  organisationId,
  enquiryId,
  client,
  values,
  before,
  labels,
  put,
  focusField,
  proceed,
  off,
}: {
  organisationId: string;
  /** Null on New event from Events, where nothing is drafted. */
  enquiryId: string | null;
  client: string;
  values: DraftValues;
  before: DraftValues;
  labels: Record<DraftField, string>;
  put: (next: DraftValues) => void;
  focusField: (field: DraftField) => void;
  proceed: () => void;
  off: boolean;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const kind = useLayout().kind;
  const [state, setState] = useState<DraftState>(() => draftFor(before));
  const [allowance, setAllowance] = useState<DraftAllowance | null>(null);
  const [asking, setAsking] = useState(false);
  const running = useRef<AbortController | null>(null);
  const latest = useRef({ values, state });
  latest.current = { values, state };

  const said =
    state.phase === 'drafting'
      ? t('enquiryDraft.drafting', { client })
      : state.phase === 'drafted'
        ? state.proposedCount === 0
          ? t('enquiryDraft.nothing')
          : t('enquiryDraft.fieldsProposed', { count: state.proposedCount })
        : state.phase === 'failed' || state.phase === 'off'
          ? t('enquiryDraft.failed')
          : null;

  useReadOut(said, { quietAtMount: true });

  useEffect(() => {
    if (enquiryId == null) return undefined;
    let current = true;
    void readAllowance().then((read) => current && setAllowance(read));

    return () => {
      current = false;
      running.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the form opens
  }, [organisationId, enquiryId]);

  async function readAllowance(): Promise<DraftAllowance | null> {
    try {
      const [assistant, tools] = await Promise.all([
        api.assistantSwitch(organisationId),
        api.assistantOrganisationTools(organisationId, DRAFT_CONTEXT),
      ]);

      return assistant.on ? tools.drafting : null;
    } catch {
      return null;
    }
  }

  /** After the commit, so the field is there to take focus. */
  const focusSoon = (field: DraftField) => setTimeout(() => focusField(field), 0);

  async function draft(): Promise<void> {
    if (off || state.phase === 'drafting' || enquiryId == null) return;
    const controller = new AbortController();
    running.current = controller;
    const late = setTimeout(() => controller.abort(), DRAFT_TIMEOUT_MS);
    setState((was) => draftStarted(was));
    const sessionId = randomUUID();

    try {
      const call = await api.askAssistantForCall(
        organisationId,
        {
          context: DRAFT_CONTEXT,
          sessionId,
          resources: [`soirely://enquiries/${enquiryId}`],
          messages: [{ role: 'user', content: t('enquiryDraft.ask') }],
        },
        controller.signal,
      );
      if (call == null || call.name !== 'propose_event')
        throw new Error('The assistant asked for no draft.');
      const proposed = await api.proposeEvent(organisationId, sessionId, call, controller.signal);
      const done = draftDelivered(
        latest.current.state,
        latest.current.values,
        { ...proposed, callId: call.callId },
        Intl.supportedValuesOf('timeZone'),
      );
      setState(done.state);
      put(done.values);
      setAllowance(await readAllowance());
    } catch (error) {
      if (controller.signal.aborted && running.current !== controller) return;
      const gone =
        error instanceof ApiError && (error.is('assistant_off') || error.is('drafting_off'));
      setState((was) => draftFailed(was, gone));
      if (gone) setAllowance(null);
    } finally {
      clearTimeout(late);
      if (running.current === controller) running.current = null;
    }
  }

  if (enquiryId == null) return null;

  /** Whatever the person changes stays theirs: a draft out now, or Draft again later, leaves it. */
  const touch = (field: DraftField) =>
    setState((was) => (was.marks[field] === 'edited' ? was : draftEdited(was, field)));

  const accept = (field: DraftField) => {
    setState((was) => draftAccepted(was, field));
    focusSoon(field);
  };

  const dismiss = (field: DraftField) => {
    const gone = draftDismissed(state, field);
    setState(gone.state);
    put({ ...values, [field]: gone.value });
    focusSoon(field);
  };

  const left = draftStillProposed(state);
  const shown = allowance != null && !draftSpent(allowance) && state.phase !== 'off';
  const cost = allowance == null ? null : draftCost(allowance);
  const costWords =
    cost == null
      ? null
      : cost.kind === 'included'
        ? t('enquiryDraft.includedLeft', { left: cost.left, count: cost.total })
        : t('enquiryDraft.costs', {
            credits: t('enquiryDraft.credits', { count: cost.credits }),
            remaining: t('enquiryDraft.creditsLeft', { count: cost.left }),
          });

  const sourceLine = (source: DraftSource): string =>
    source === 'enquiry'
      ? t('enquiryDraft.fromEnquiry')
      : t('enquiryDraft.fromNote', {
          date: noteWhen(source.writtenAt, new Date(), locale),
          quote: source.quote,
        });

  const strip = (field: DraftField): ReactNode => {
    const proposal = draftProposalOf(state, field);
    if (proposal == null) return null;

    const source = sourceLine(proposal.source);

    return (
      <View style={styles.strip} testID={`eventForm.assist.${field}`}>
        <View
          accessible
          accessibilityLabel={t('enquiryDraft.proposedFor', { field: labels[field], source })}
          style={styles.strip}
        >
          <View style={styles.mark}>
            <View style={styles.ring} />
            <Text size={13.5} weight="semibold" style={styles.markWord}>
              {t('enquiryDraft.proposed')}
            </Text>
          </View>
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.lines]}>
            {source}
          </Text>
        </View>
        <View style={styles.actions}>
          <TextAction
            label={t('enquiryDraft.accept')}
            accessibilityLabel={t('enquiryDraft.acceptField', { field: labels[field] })}
            off={off}
            onPress={() => accept(field)}
            testID={`eventForm.assist.${field}.accept`}
          />
          <TextAction
            label={t('enquiryDraft.dismiss')}
            accessibilityLabel={t('enquiryDraft.dismissField', { field: labels[field] })}
            off={off}
            onPress={() => dismiss(field)}
            testID={`eventForm.assist.${field}.dismiss`}
          />
        </View>
      </View>
    );
  };

  const panel = (
    <View style={styles.panel}>
      {shown && (
        <Pill
          label={state.drafts > 0 ? t('enquiryDraft.again') : t('enquiryDraft.draft')}
          kind={off || state.phase === 'drafting' ? 'off' : 'secondary'}
          glyph="sparkle"
          full={kind === 'phone'}
          height={tokens.sizeHit}
          onPress={() => void draft()}
          testID="eventForm.assist.draft"
        />
      )}
      {shown && costWords != null && (
        <Text
          size={13}
          weight="medium"
          style={[styles.secondary, styles.lines, styles.cost]}
          testID="eventForm.assist.cost"
        >
          {costWords}
        </Text>
      )}
      {said != null && (
        <View style={styles.line}>
          {state.phase === 'drafting' ? (
            <TurningMark side={16} />
          ) : (
            <Glyph
              name={state.phase === 'drafted' ? 'info' : 'alert'}
              size={16}
              ink={tokens.colorInkSecondary}
              weight={2.2}
            />
          )}
          <Text size={14.5} weight="semibold" style={[styles.secondary, styles.grow]}>
            {said}
          </Text>
        </View>
      )}
    </View>
  );

  const tail = state.phase === 'drafted' && (state.notesNotRead > 0 || state.settle.length > 0) && (
    <View style={styles.tail} testID="eventForm.assist.tail">
      {state.notesNotRead > 0 && (
        <Text size={14.5} weight="medium" style={[styles.secondary, styles.lines]}>
          {t('enquiryDraft.notesRead', { read: state.notesRead, count: state.notesNotRead })}
        </Text>
      )}
      {state.settle.length > 0 && (
        <View style={styles.settle}>
          <Text size={16} weight="semibold" accessibilityRole="header">
            {t('enquiryDraft.settle')}
          </Text>
          {state.settle.map((one) => (
            <View key={one} style={styles.item}>
              <Text size={15} weight="medium" accessible={false}>
                •
              </Text>
              <Text size={15} weight="medium" style={[styles.grow, styles.lines]}>
                {one}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const keep = () => {
    setAsking(false);
    const first = left[0];
    if (first != null) focusSoon(first);
  };
  const go = () => {
    setAsking(false);
    proceed();
  };
  const title = t('enquiryDraft.askTitle', { count: left.length });
  const line = t('enquiryDraft.askLine', { count: left.length });
  const check = t('enquiryDraft.check', { count: left.length });
  const ask: AskProps | null =
    asking && kind === 'tabletLandscape'
      ? {
          title,
          line,
          keep: { label: check, testID: 'eventForm.assist.check' },
          confirm: { label: t('eventForm.create'), testID: 'eventForm.assist.create' },
          onKeep: keep,
          onConfirm: go,
        }
      : null;
  const over =
    asking && kind !== 'tabletLandscape'
      ? {
          layer: (
            <SheetLayer onClose={keep} label={check}>
              <View style={[styles.sheet, kind === 'phone' && styles.sheetPhone]}>
                <Text size={20} weight="bold" accessibilityRole="header">
                  {title}
                </Text>
                <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
                  {line}
                </Text>
                <View style={styles.sheetActions}>
                  <Pill
                    label={t('eventForm.create')}
                    onPress={go}
                    testID="eventForm.assist.create"
                  />
                  <Pill
                    label={check}
                    kind="secondary"
                    onPress={keep}
                    testID="eventForm.assist.check"
                  />
                </View>
              </View>
            </SheetLayer>
          ),
          onClose: keep,
        }
      : null;

  return {
    panel,
    tail,
    strip,
    touch,
    ask,
    over,
    /** Create event with proposals left asks first; true while it asks. */
    holds: () => {
      if (left.length === 0) return false;
      setAsking(true);

      return true;
    },
    callId: () => draftCallToName(state),
  };
}

const styles = StyleSheet.create({
  panel: { gap: tokens.spaceMd, alignItems: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 15 * 1.45 },
  cost: { marginTop: -tokens.spaceSm, alignSelf: 'stretch' },
  strip: { gap: tokens.spaceXs, alignItems: 'flex-start' },
  mark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
    paddingLeft: 6,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAttentionTint,
  },
  ring: {
    width: 12,
    height: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorAttention,
    borderRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  markWord: { color: tokens.colorAttentionText },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
  tail: {
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
  },
  settle: { gap: tokens.spaceXs },
  item: { flexDirection: 'row', gap: tokens.spaceSm },
  sheet: { gap: tokens.spaceSm, padding: tokens.space3xl },
  sheetPhone: { paddingBottom: tokens.space5xl },
  sheetActions: { gap: tokens.spaceMd, paddingTop: tokens.spaceLg },
});
