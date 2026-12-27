import { MOST_PICKED } from '@soirely/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Helper, KitMark, Notice, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Chevron, Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Bar, type BodyHandle, Foot, Layer, LayerBody, useArrival } from './AddingGuestsLayer.tsx';
import { Card, WideButton } from './AddingGuestsParts.tsx';
import { ReviewRow, type RowActions, type RowHandle } from './AddingGuestsRow.tsx';
import {
  type Judged,
  type Row,
  type Saving,
  type Summary,
  type Visited,
  nextToFix,
  removeSaid,
  sharedNames,
  stillToPick,
  visit,
} from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import { addLabel, introOf, peopleLine, summaryLine, titleOf } from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const FOOT_CLEAR = 36;

export interface ReviewProps {
  source: Source;
  all: readonly Judged[];
  summary: Summary;
  picked: number;
  lastKept: string | null;
  saving: Saving;
  /** Add was pressed with rows to fix: the count stays in the foot until none are left. */
  tried: boolean;
  startAt: number | null;
  covered: boolean;
  arrives: boolean;
  onRow: RowActions['onRow'];
  onRemove: (key: string) => void;
  onNumbers: (key: string) => void;
  onTried: () => void;
  onAdd: () => void;
  onCancel: () => void;
  onLeave: () => void;
  onPickAgain: () => void;
}

export function Review(props: ReviewProps) {
  const { t } = useSpeech();
  const { source, all, summary, saving, covered, startAt } = props;
  const phone = useShellLayout() === 'phone';
  const title = useArrival(covered);
  const body = useRef<BodyHandle>(null);
  const reduced = useReducedMotion();
  const handles = useRef(new Map<string, RowHandle>());
  const tops = useRef(new Map<string, number>());
  const rowsTop = useRef(0);
  const visited = useRef<Visited | null>(null);
  const [opensAt] = useState(() => (startAt == null ? null : (all[startAt - 1]?.row.key ?? null)));
  const settling = useRef(opensAt != null);
  const latest = useRef(props);

  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    if (opensAt == null) return undefined;
    if (latest.current.tried) visited.current = visit(latest.current.all, opensAt);
    const settled = setTimeout(() => {
      settling.current = false;
    }, OPENS_WITHIN_MS);

    return () => clearTimeout(settled);
  }, [opensAt]);

  const settle = useCallback(() => {
    const top = opensAt == null ? undefined : tops.current.get(opensAt);
    if (settling.current && top != null) body.current?.toRow(rowsTop.current + top, false);
  }, [opensAt]);

  const letGo = () => {
    settling.current = false;
  };

  const goTo = useCallback(
    (key: string | null) => {
      settling.current = false;
      if (key == null) return;
      visited.current = visit(latest.current.all, key);
      const handle = handles.current.get(key);
      const field = Keyboard.isVisible() ? handle?.field() : null;
      const top = tops.current.get(key);
      if (top != null) body.current?.toRow(rowsTop.current + top, !reduced && field == null);
      if (field != null) focusChecked(field);
      else moveScreenReaderFocus(handle?.heading.current ?? null);
    },
    [reduced],
  );
  const next = () => goTo(nextToFix(all, visited.current));
  const toFirst = () =>
    goTo(nextToFix(all, null) ?? all.find((one) => one.match != null)?.row.key ?? null);
  const add = () => {
    if (saving.at === 'review' && summary.fix > 0) {
      props.onTried();
      goTo(nextToFix(all, null));
      return;
    }
    Keyboard.dismiss();
    props.onAdd();
  };

  const actions = useMemo<RowActions>(
    () => ({
      onRow: (key: string, change: Partial<Omit<Row, 'key'>>) => {
        settling.current = false;
        latest.current.onRow(key, change);
      },
      onNumbers: (key) => {
        Keyboard.dismiss();
        latest.current.onNumbers(key);
      },
      onRemove: (key) => {
        settling.current = false;
        const rows = latest.current.all;
        const at = rows.findIndex((one) => one.row.key === key);
        const beside = rows[at + 1] ?? rows[at - 1];
        latest.current.onRemove(key);
        requestAnimationFrame(() =>
          moveScreenReaderFocus(
            beside == null
              ? title.current
              : (handles.current.get(beside.row.key)?.heading.current ?? null),
          ),
        );
      },
      register: (key, handle) => {
        if (handle == null) handles.current.delete(key);
        else handles.current.set(key, handle);
      },
      onAt: (key, y) => {
        tops.current.set(key, y);
        if (key === opensAt) settle();
      },
    }),
    [opensAt, settle, title],
  );

  const shared = useMemo(() => sharedNames(all.map((one) => one.row)), [all]);
  const rows = useMemo(() => all.map((one) => one.row), [all]);
  const frozen = saving.at === 'unconfirmed' || (saving.at === 'adding' && saving.again);
  const sending = saving.at === 'adding';
  const empty = all.length === 0;

  return (
    <Layer
      size="review"
      covered={covered}
      arrives={props.arrives}
      onEscape={props.onCancel}
      testID="demo.addingGuests.review"
    >
      <Bar
        title={titleOf(t, source)}
        titleRef={title}
        onCancel={props.onCancel}
        ruled={!phone}
        testID="demo.addingGuests.review"
      />
      <LayerBody
        handle={body}
        foot={FOOT_CLEAR}
        onTouched={letGo}
        testID="demo.addingGuests.review.body"
      >
        {empty ? (
          <NobodyLeft source={source} onPickAgain={props.onPickAgain} />
        ) : (
          <>
            <Opening {...props} frozen={frozen} dimmed={sending && !frozen} onSummary={toFirst} />
            <View
              style={[styles.rows, sending && !frozen && styles.dimmed]}
              pointerEvents={sending ? 'none' : 'auto'}
              onLayout={(event) => {
                rowsTop.current = event.nativeEvent.layout.y;
                settle();
              }}
            >
              {all.map((one, at) => (
                <ReviewRow
                  key={one.row.key}
                  one={one}
                  count={all.length}
                  source={source}
                  removal={removeSaid(rows, at, shared)}
                  frozen={frozen}
                  actions={actions}
                />
              ))}
            </View>
          </>
        )}
      </LayerBody>
      {!empty && (
        <ReviewFoot
          summary={summary}
          saving={saving}
          tried={props.tried}
          onNext={next}
          onAdd={add}
          onLeave={props.onLeave}
        />
      )}
    </Layer>
  );
}

const OPENS_WITHIN_MS = 1500;

function Opening({
  source,
  all,
  summary,
  picked,
  lastKept,
  saving,
  frozen,
  dimmed,
  onSummary,
}: ReviewProps & { frozen: boolean; dimmed: boolean; onSummary: () => void }) {
  const { t } = useSpeech();
  const looks = summaryLine(t, summary);
  const trouble = saving.at === 'review' ? saving.trouble : null;
  const over = stillToPick(picked);
  const retries = saving.at !== 'unconfirmed' || saving.replay;

  const noticed = trouble != null || over > 0 || lastKept != null || frozen;

  return (
    <View style={styles.opening}>
      {!frozen && (
        <Words
          size={15}
          line={1.45}
          ink={tokens.colorInkSecondary}
          accessible
          style={[styles.intro, dimmed && styles.dimmed]}
          testID="demo.addingGuests.review.intro"
        >
          {introOf(t, source, all.length, summary.guests)}
        </Words>
      )}
      {trouble != null && (
        <View style={styles.afterIntro}>
          <Notice
            kind="fail"
            words={t(trouble === 'offline' ? 'guestList.offlineRefused' : 'guestList.notAdded')}
            testID="demo.addingGuests.review.trouble"
          />
          <View style={styles.kept}>
            <Helper>
              {t(trouble === 'offline' ? 'fromContacts.offlineKept' : 'fromContacts.everyoneKept')}
            </Helper>
          </View>
        </View>
      )}
      {frozen && (
        <Notice
          kind="heed"
          title={t('adding.unconfirmed')}
          words={
            retries
              ? t('adding.retry', { addLabel: addLabel(t, summary.guests) })
              : t('adding.noRetry')
          }
          testID="demo.addingGuests.review.unconfirmed"
        />
      )}
      {over > 0 && !frozen && (
        <View style={styles.afterIntro}>
          <Notice
            kind="heed"
            title={t('fromContacts.only250')}
            words={t('adding.showing', { shown: MOST_PICKED, picked, left: over })}
            testID="demo.addingGuests.review.over"
          />
        </View>
      )}
      {lastKept != null && !frozen && (
        <View style={styles.afterIntro}>
          <Notice
            kind="heed"
            words={t('pastedGuests.only250', { name: lastKept })}
            testID="demo.addingGuests.review.over"
          />
        </View>
      )}
      {looks != null && (
        <View
          style={[noticed ? styles.afterNotice : styles.afterIntro, dimmed && styles.dimmed]}
          pointerEvents={dimmed ? 'none' : 'auto'}
        >
          <SummaryCard words={looks} onPress={onSummary} />
        </View>
      )}
    </View>
  );
}

function SummaryCard({ words, onPress }: { words: string; onPress: () => void }) {
  const mark = useMarkSize(17);

  return (
    <Card>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={words}
        testID="demo.addingGuests.review.summary"
      >
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.2} />
        <Words size={15} weight="semibold" figures style={styles.grow}>
          {words}
        </Words>
        <Chevron />
      </Pressable>
    </Card>
  );
}

function NobodyLeft({ source, onPickAgain }: { source: Source; onPickAgain: () => void }) {
  const { t } = useSpeech();
  const words = t(source === 'pasted' ? 'pastedGuests.allRemoved' : 'fromContacts.allRemoved');

  return (
    <View style={styles.nobody}>
      <ReadOut words={words}>
        <Words size={17} weight="semibold" accessible testID="demo.addingGuests.review.nobodyLeft">
          {words}
        </Words>
      </ReadOut>
      {source === 'contacts' && (
        <WideButton
          label={t('fromContacts.pickAgain')}
          kind="tint"
          glyph="users"
          hugs
          onPress={onPickAgain}
          testID="demo.addingGuests.review.pickAgain"
        />
      )}
    </View>
  );
}

function ReviewFoot({
  summary,
  saving,
  tried,
  onNext,
  onAdd,
  onLeave,
}: Pick<ReviewProps, 'summary' | 'saving' | 'tried' | 'onAdd' | 'onLeave'> & {
  onNext: () => void;
}) {
  const { t } = useSpeech();
  const people = peopleLine(t, summary);
  const holding = tried && summary.fix > 0 && saving.at === 'review';
  const sending = saving.at === 'adding';

  if (saving.at === 'unconfirmed' && !saving.replay)
    return (
      <Foot>
        <WideButton
          label={t('adding.returnToGuests')}
          kind="tint"
          onPress={onLeave}
          testID="demo.addingGuests.review.return"
        />
      </Foot>
    );

  return (
    <Foot>
      {holding ? (
        <FixBar fix={summary.fix} onNext={onNext} />
      ) : (
        people != null && (
          <Words size={13} ink={tokens.colorInkSecondary} figures accessible style={styles.people}>
            {people}
          </Words>
        )
      )}
      <WideButton
        label={
          sending
            ? t('fromContacts.adding', { count: summary.guests })
            : addLabel(t, summary.guests)
        }
        kind={summary.guests === 0 ? 'off' : 'main'}
        sending={sending}
        onPress={onAdd}
        testID="demo.addingGuests.review.add"
      />
    </Foot>
  );
}

function FixBar({ fix, onNext }: { fix: number; onNext: () => void }) {
  const { t } = useSpeech();
  const words = t('fromContacts.fixRows', { count: fix });
  const mark = useMarkSize(16);
  const chevron = useMarkSize(18);
  const stacked = useStacked();

  return (
    <View style={[styles.fixRow, stacked && styles.fixStacked]}>
      <ReadOut
        words={words}
        interrupts
        style={[styles.fix, !stacked && styles.fixBeside, jewelled('ruby', 18, 0.22)]}
        testID="demo.addingGuests.review.fix"
      >
        <View style={styles.fixMark}>
          <KitMark name="x" size={mark} ink={tokens.colorInkOnDark} weight={2.6} />
        </View>
        <Words
          size={13}
          line={1.35}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          accessible
          style={styles.grow}
        >
          {words}
        </Words>
      </ReadOut>
      <Pressable
        onPress={onNext}
        style={({ pressed }) => [styles.next, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('adding.nextSaid')}
        testID="demo.addingGuests.review.next"
      >
        <Mark name="down" size={chevron} ink={tokens.colorAccent} weight={2.4} />
        <Words size={16} line={1.25} weight="semibold" ink={tokens.colorAccent}>
          {t('adding.next')}
        </Words>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  dimmed: { opacity: 0.6 },
  opening: { paddingBottom: 8 },
  intro: { paddingHorizontal: 4 },
  afterIntro: { marginTop: 11 },
  afterNotice: { marginTop: 8 },
  kept: { paddingTop: 6, paddingHorizontal: 4 },
  summary: {
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 13,
  },
  rows: { gap: 8 },
  nobody: { gap: 10, paddingTop: 8, paddingHorizontal: 4 },
  people: { paddingHorizontal: 4, paddingBottom: 10 },
  fixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  fixStacked: { flexDirection: 'column', alignItems: 'stretch' },
  fixBeside: { flex: 1, minWidth: 0 },
  fix: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 14,
  },
  fixMark: { alignSelf: 'flex-start', paddingTop: 1 },
  next: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingLeft: 18,
    paddingRight: 20,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
});
