import { useRef } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import { Pill } from '../../components/SettingsParts.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { Row, RowList, TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { membersOf } from '../assistant/seatProposal.ts';
import type { Action } from './SeatingActs.ts';
import { free } from './SeatingGeometry.ts';
import {
  type Seating,
  hexOf,
  isPickedChair,
  itemOf,
  ofWords,
  partyOf,
  partySize,
  partyWho,
  seatable,
  sectionName,
  sectionOf,
  shapeWord,
  withSpace,
} from './SeatingModel.ts';
import { ChairRow } from './SeatingPanel.tsx';
import { Notice, ShapeTile, SheetTitle } from './SeatingParts.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import type { Item } from './SeatingSample.ts';
import { W, say } from './SeatingWords.ts';

type Go = (action: Action) => void;

export function tile(m: Seating, it: Item) {
  const sec = sectionOf(m, it.sec);
  return <ShapeTile kind={it.kind} hex={sec == null ? null : hexOf(sec.colour)} />;
}

function ChairActions({ m, go, it, chair }: { m: Seating; go: Go; it: Item; chair: number }) {
  const state = it.chairs[chair]?.state;
  if (!seatable(m) || state == null) return null;
  return (
    <View style={styles.actions}>
      {state === 'taken' && (
        <TextAction
          label={W.unseat}
          onPress={() => go({ type: 'unseat', id: it.id, chair })}
          off={m.offline}
          testID="seating.sheet.unseat"
        />
      )}
      {state === 'taken' && (
        <TextAction
          label={W.moveTo}
          onPress={() => go({ type: 'sheet', sheet: { kind: 'move', id: it.id, chair } })}
          off={m.offline}
          testID="seating.sheet.moveTo"
        />
      )}
      <TextAction
        label={state === 'unusable' ? W.markUsable : W.markUnusable}
        onPress={() => go({ type: 'mark', id: it.id, chair })}
        off={m.offline}
        testID="seating.sheet.mark"
      />
    </View>
  );
}

function TableSheet({ m, go, close }: { m: Seating; go: Go; close: () => void }) {
  const it = m.sheet?.kind === 'table' ? itemOf(m, m.sheet.id) : null;
  if (it == null) return null;
  const party = partyOf(m, m.picked);
  return (
    <ScrollView contentContainerStyle={styles.sheet}>
      <SheetTitle title={it.name} onClose={close} />
      {m.offline && <Notice words={W.changesNeedConnection} tone="note" />}
      <Text size={14} weight="medium" style={styles.secondary}>
        {`${sectionName(m, it)} · ${shapeWord(it)} · ${ofWords(it)}`}
      </Text>
      {party != null && !m.offline && (
        <Notice words={say.pick(partyWho(party), party.plus)} tone="note" />
      )}
      {party != null && !m.offline && (
        <AccessRequests
          m={m}
          people={membersOf(party)}
          style={styles.picked}
          testID="seating.sheet.asked"
        />
      )}
      {it.chairs.map((chair, i) => (
        <View key={i}>
          <ChairRow
            it={it}
            index={i}
            onPress={party == null ? () => go({ type: 'sheetChair', chair: i }) : undefined}
            selected={m.chair === i || (party != null && isPickedChair(m, it.id, i))}
            trail={
              party != null && isPickedChair(m, it.id, i) ? (
                <Text size={14} weight="medium" style={styles.secondary}>
                  {W.beingMoved}
                </Text>
              ) : party != null &&
                seatable(m) &&
                (chair.state === 'empty' || chair.state === 'taken') ? (
                <Pill
                  label={chair.state === 'empty' ? W.seatHere : W.swap}
                  kind={m.offline ? 'off' : chair.state === 'empty' ? 'primary' : 'secondary'}
                  full={false}
                  height={tokens.sizeHitPhonePrimary}
                  onPress={() =>
                    chair.state === 'empty'
                      ? go({ type: 'seatAt', id: it.id, chair: i })
                      : go({ type: 'ask', ask: { kind: 'swap', id: it.id, chair: i } })
                  }
                  testID={`seating.sheet.${chair.state === 'empty' ? 'seatHere' : 'swap'}.${i}`}
                />
              ) : undefined
            }
          />
          {chair.state === 'taken' && chair.who != null && (
            <AccessRequests
              m={m}
              people={[chair.who]}
              style={styles.asked}
              testID={`seating.sheet.asked.${i}`}
            />
          )}
          {m.chair === i && party == null && <ChairActions m={m} go={go} it={it} chair={i} />}
          {m.chair === i && m.fields.errors.chair != null && (
            <Notice words={m.fields.errors.chair} tone="red" />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

function MoveSheet({ m, go, close }: { m: Seating; go: Go; close: () => void }) {
  const sheet = m.sheet?.kind === 'move' ? m.sheet : null;
  const it = sheet == null ? null : itemOf(m, sheet.id);
  const who = sheet == null ? null : it?.chairs[sheet.chair]?.who;
  if (sheet == null || it == null || who == null) return null;
  return (
    <ScrollView contentContainerStyle={styles.sheet}>
      <SheetTitle title={say.moveWho(who)} onClose={close} />
      {m.offline && <Notice words={W.changesNeedConnection} tone="note" />}
      <Text size={14} weight="medium" style={styles.secondary}>
        {W.moveToLine}
      </Text>
      <RowList
        items={withSpace(m.items)
          .filter((t) => t.id !== it.id)
          .map((t) => ({
            key: t.id,
            inset: 52,
            row: (
              <Row
                title={t.name}
                line={m.offline ? undefined : say.freeLine(sectionName(m, t), free(t))}
                below={
                  m.offline ? (
                    <Text size={14} weight="medium" wholeLines={1.4} style={styles.offInk}>
                      {say.freeLine(sectionName(m, t), free(t))}
                    </Text>
                  ) : undefined
                }
                accessibilityLabel={`${t.name}. ${say.freeLine(sectionName(m, t), free(t))}`}
                lead={tile(m, t)}
                opens={!m.offline}
                off={m.offline}
                pad={8}
                onPress={() => go({ type: 'moveTo', id: it.id, chair: sheet.chair, to: t.id })}
                testID={`seating.move.${t.id}`}
              />
            ),
          }))}
      />
    </ScrollView>
  );
}

function ShortSheet({ m, go }: { m: Seating; go: Go }) {
  const it = m.sheet?.kind === 'short' ? itemOf(m, m.sheet.id) : null;
  const party = partyOf(m, m.picked);
  if (it == null || party == null) return null;
  return (
    <View style={styles.sheet}>
      <SheetTitle
        title={say.short(it.name, free(it))}
        onClose={() => go({ type: 'sheet', sheet: null })}
      />
      <Text size={16} weight="medium">
        {say.partyIs(partyWho(party), partySize(party))}
      </Text>
      <Pill
        label={say.seatJust(partyWho(party))}
        kind={m.offline ? 'off' : 'primary'}
        onPress={() => go({ type: 'seatJust' })}
        testID="seating.short.just"
      />
      <Pill
        label={W.cancel}
        kind="secondary"
        onPress={() => go({ type: 'cancelPick' })}
        testID="seating.short.cancel"
      />
    </View>
  );
}

/** A table's sheet (sc-4027) and the sheets it opens; on the iPad too, from a tap outside Arrange (sc-5033). */
export function Sheets({ m, go }: { m: Seating; go: Go }) {
  const opener = useRef<ViewInstance>(null);
  const close = () => go({ type: 'sheet', sheet: null });
  const kind = m.sheet?.kind;
  return (
    <Sheet
      open={kind === 'table' || kind === 'move' || kind === 'short'}
      onClose={close}
      scrimLabel={W.close}
      opener={opener}
      testID="seating.sheet"
    >
      {kind === 'table' && <TableSheet m={m} go={go} close={close} />}
      {kind === 'move' && <MoveSheet m={m} go={go} close={close} />}
      {kind === 'short' && <ShortSheet m={m} go={go} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  offInk: { color: tokens.colorInkTertiary },
  picked: { paddingLeft: 26, paddingBottom: tokens.spaceSm },
  asked: { paddingLeft: 34, paddingBottom: tokens.spaceSm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, paddingLeft: 34 },
  sheet: {
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
  },
});
