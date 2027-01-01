import { type QueueBoardSection, type RunOutPanelRead, floorTables } from '@soirely/domain';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { Behind } from '../Behind.tsx';
import { StationSheet } from '../kitchenStation/StationSheets.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { ServiceTabBar } from '../serviceNext/NextFoot.tsx';
import { TopLine } from '../serviceNext/NextHead.tsx';
import { PressZone } from '../serviceNext/PressZone.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { tabFoot } from '../tabFoot.ts';
import { FireSheet } from './FireSheet.tsx';
import { GiveSheet } from './GiveSheet.tsx';
import type { Now, Open } from './leadNow.ts';
import { type Reads, serviceTabs } from './LeadPage.tsx';
import { BulkQuestion, StepQuestion } from './LeadQuestions.tsx';
import type { LeadActs } from './leadScreen.ts';
import { OnItCard, QueueCard, lineOfSection } from './QueueCards.tsx';
import { ChooseSheet, RunOutPage, RunOutPanel } from './RunOut.tsx';
import { TableOver } from './TablePanel.tsx';

interface LayersProps {
  now: Now;
  reads: Reads;
  panel: RunOutPanelRead | null;
  section: QueueBoardSection | null;
  /** Which opening this is: what has just opened takes no press in its first half second. */
  asked: number;
  /** Goes up with each change of what can be pressed about a dish that ran out. */
  choices: number;
  acts: LeadActs;
}

/** What stands over the page on this screen: an iPad has some of it on the page itself. */
export function coversPage(open: Open | null, layout: ReturnType<typeof useShellLayout>): boolean {
  if (open == null) return false;
  if (open.kind === 'queue') return layout === 'phone';

  return open.kind !== 'table' || layout === 'portrait';
}

/** The sheets and questions of the floor lead's service. */
export function LeadLayers({ now, reads, panel, section, asked, choices, acts }: LayersProps) {
  const layout = useShellLayout();
  const { open } = now;
  if (open == null || !coversPage(open, layout)) return null;
  const { room, floor, board } = reads;

  switch (open.kind) {
    case 'fire':
      return <FireSheet {...{ now, room, asked, acts }} firing={open} />;
    case 'confirm':
      return <StepQuestion {...{ now, room, asked, acts }} step={open.step} />;
    case 'queue':
      return section == null ? null : <SectionSheet {...{ board, section, now, asked, acts }} />;
    case 'give': {
      const alert = reads.going.alerts.find(
        (one) => one.kind === 'paused' && one.tray === open.tray,
      );

      return alert?.kind === 'paused' ? (
        <GiveSheet {...{ floor, alert, now, asked, acts }} />
      ) : null;
    }
    case 'table': {
      const table = floorTables(floor).find(({ key }) => key === open.table);

      return table == null ? null : <TableOver {...{ floor, table, acts }} />;
    }
    case 'runOut':
      return panel == null ? null : (
        <RanOut {...{ now, reads, panel, asked, choices, acts }} over={open.over} />
      );
  }
}

type Over = Extract<Open, { kind: 'runOut' }>['over'];

function RanOut({
  now,
  reads,
  panel,
  over,
  asked,
  choices,
  acts,
}: Omit<LayersProps, 'panel' | 'section'> & { panel: RunOutPanelRead; over: Over }) {
  const phone = useShellLayout() === 'phone';
  const covered = over != null;
  const inside = { panel, now, acts, changes: choices };

  return (
    <>
      {phone ? (
        <RunOutOnPhone {...inside} covered={covered} manage={reads.manage} />
      ) : (
        <RunOutPanel {...inside} covered={covered} />
      )}
      {over?.kind === 'one' && <ChooseSheet {...{ panel, now, asked, acts }} guest={over.guest} />}
      {over?.kind === 'all' && <BulkQuestion {...{ panel, asked, acts }} choice={over.choice} />}
    </>
  );
}

/** A phone has the dish that ran out on a page of its own, with the service behind it. */
function RunOutOnPhone({
  covered,
  manage,
  ...props
}: {
  panel: RunOutPanelRead;
  now: Now;
  changes: number;
  covered: boolean;
  manage: boolean;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const insets = useSafeAreaInsets();
  const bar = tabFoot(insets.bottom);

  return (
    <Behind
      style={[StyleSheet.absoluteFill, styles.page, { paddingTop: insets.top }]}
      covered={covered}
      accessibilityViewIsModal={!covered}
      testID="lead.runOut"
    >
      <TopLine
        back={t('service.run.title')}
        onBack={props.acts.close}
        control={null}
        testID="lead.runOut.back"
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bar + PHONE_TAB_BAR + 24 }]}
        testID="lead.runOut.scroll"
      >
        <RunOutPage {...props} />
      </ScrollView>
      <ServiceTabBar
        {...serviceTabs(manage, props.acts)}
        phone
        style={[styles.tabs, { bottom: bar }]}
      />
    </Behind>
  );
}

/** A section's people and its queue, on a phone. */
function SectionSheet({
  board,
  section,
  now,
  asked,
  acts,
}: Pick<Reads, 'board'> &
  Pick<LayersProps, 'now' | 'asked' | 'acts'> & {
    section: QueueBoardSection;
  }) {
  const speech = useSpeech();

  return (
    <StationSheet
      title={section.name}
      line={lineOfSection(speech, section)}
      close={speech.t('service.room.close')}
      onClose={acts.close}
      testID="lead.queueSheet"
    >
      <PressZone stands={asked} strict isNew style={styles.section}>
        <OnItCard board={board} section={section} />
        <QueueCard {...{ section, now, acts }} roomy={false} />
      </PressZone>
    </StationSheet>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: BOARD.colorPage },
  content: { paddingTop: 8, paddingHorizontal: 20 },
  section: { gap: 10 },
  tabs: { position: 'absolute', left: 18, right: 18 },
});
