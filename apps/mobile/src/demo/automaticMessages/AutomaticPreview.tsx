import { type RefObject, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { TurningMark } from '../../components/Summary.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import {
  AtFirstLine,
  CardHeading,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { Card, WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Channel } from '../writeToGuests/writeRules.ts';
import { EVENT } from '../writeToGuests/writeSample.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Act, Flow, Layer } from './automaticFlow.ts';
import { nameOf, rulesWords, whenItGoes } from './automaticLines.ts';
import { INK2, Prose, SmallHead } from './AutomaticParts.tsx';
import { type Previewed, channelIn, previewOf, renderedFor, tabsOf } from './automaticPreview.ts';
import { Received } from './AutomaticReceived.tsx';
import type { Message, Setup } from './automaticRules.ts';
import { tableOf } from './automaticSample.ts';
import { AutomaticSheet } from './AutomaticSheet.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const TAB = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;
const WHEN: Readonly<Record<Message, readonly KitGlyph[]>> = {
  reminders: ['users', 'info', 'clock'],
  before: ['clock'],
};

/** What the first guest due would receive, by each channel that carries it, and when it goes. Nothing in it changes anything. */
export function PreviewSheet({
  layer,
  flow,
  act,
}: {
  layer: Extract<Layer, { kind: 'preview' }>;
  flow: Flow;
  act: (one: Act) => void;
}) {
  const { t } = useWords();
  const { name } = useSpeech().event;
  const { setup } = flow.live;
  const { message, read, rules } = layer;
  const [opensAtRules] = useState(rules && flow.reads === 0);
  const body = useRef<BodyHandle>(null);
  const text = useRef<ViewInstance>(null);
  const previewed = previewOf(setup, message);
  const ready = read.status === 'ready';
  const tabs = ready ? tabsOf(previewed) : [];
  const channel = channelIn(previewed, layer.channel);
  const example = ready && previewed.kind === 'example' ? previewed.why : null;
  const status = useRef(read.status);

  useEffect(() => {
    const before = status.current;
    status.current = read.status;
    if (before === read.status) return undefined;
    if (read.status === 'failed') readOut(story(t, 'previewFailed'));
    if (read.status === 'loading') readOut(story(t, 'previewLoading'));
    if (read.status !== 'ready' || !rules) return undefined;
    const wait = setTimeout(() => body.current?.show(text.current), 80);

    return () => clearTimeout(wait);
  }, [read.status, rules, t]);

  return (
    <AutomaticSheet
      title={nameOf(t, message)}
      tall
      startsAtEnd={opensAtRules}
      body={body}
      onClose={() => act({ do: 'close' })}
      testID="demo.automatic.preview"
    >
      <View style={styles.column}>
        {tabs.length > 0 && (
          <Tabs tabs={tabs} chosen={channel} onTab={(next) => act({ do: 'tab', channel: next })} />
        )}
        <View style={styles.heading}>
          <SmallHead>{story(t, example == null ? 'previewHeading' : 'example')}</SmallHead>
          {example != null && (
            <Words size={14} line={1.4} ink={INK2} accessible style={styles.why}>
              {story(t, example === 'noSend' ? 'exampleNoSend' : 'exampleNobody')}
            </Words>
          )}
        </View>
        {ready ? (
          <Received
            rendered={renderedFor(setup, message, previewed, channel, factsOf(previewed, name))}
            language={previewed.language}
          />
        ) : (
          <NotYet failed={read.status === 'failed'} onAgain={() => act({ do: 'again' })} />
        )}
        <WhenItGoes
          setup={setup}
          message={message}
          open={rules}
          text={text}
          onFold={() => {
            act({ do: 'fold' });
            if (!rules) setTimeout(() => body.current?.show(text.current), 80);
          }}
        />
      </View>
    </AutomaticSheet>
  );
}

const factsOf = (previewed: Previewed, name: string) => ({
  name,
  hosts: EVENT.hosts,
  venue: EVENT.venue,
  table: previewed.kind === 'guest' ? tableOf(previewed.guest.id) : null,
});

function Tabs({
  tabs,
  chosen,
  onTab,
}: {
  tabs: readonly Channel[];
  chosen: Channel;
  onTab: (channel: Channel) => void;
}) {
  const { t } = useWords();
  const stacked = useStacked();

  return (
    <View style={[styles.tabs, stacked && styles.tabsStacked]} accessibilityRole="tablist">
      {tabs.map((channel) => {
        const on = channel === chosen;
        const word = t(`eventMessages.${TAB[channel]}`);

        return (
          <Pressable
            key={channel}
            onPress={() => onTab(channel)}
            style={({ pressed }) => [
              styles.tab,
              !stacked && styles.tabShares,
              on && styles.tabOn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="tab"
            accessibilityLabel={word}
            accessibilityState={{ selected: on }}
            testID={`demo.automatic.preview.${channel}`}
          >
            <Words size={14} weight="semibold" ink={on ? tokens.colorInk : INK2}>
              {word}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

function NotYet({ failed, onAgain }: { failed: boolean; onAgain: () => void }) {
  const { t } = useWords();
  const turning = useMarkSize(18);
  const warn = useMarkSize(20);
  if (!failed)
    return (
      <Card style={styles.state}>
        <HeardAsOne
          said={story(t, 'previewLoading')}
          style={styles.loading}
          accessibilityState={{ busy: true }}
        >
          <TurningMark side={turning} />
          <Words size={15} line={1.4} ink={INK2} style={styles.shrink}>
            {story(t, 'previewLoading')}
          </Words>
        </HeardAsOne>
      </Card>
    );

  return (
    <Card style={styles.state} testID="demo.automatic.preview.failed">
      <View style={styles.failed}>
        <AtFirstLine on words={15} line={1.45} mark={warn}>
          <KitMark name="warn" size={warn} ink={tokens.colorInk} weight={2.2} />
        </AtFirstLine>
        <Prose style={styles.grow}>{story(t, 'previewFailed')}</Prose>
      </View>
      <WideButton
        label={t('eventMessages.tryAgain')}
        kind="tint"
        glyph="refresh"
        hugs
        onPress={onAgain}
        testID="demo.automatic.preview.again"
      />
    </Card>
  );
}

function WhenItGoes({
  setup,
  message,
  open,
  text,
  onFold,
}: {
  setup: Setup;
  message: Message;
  open: boolean;
  text: RefObject<ViewInstance | null>;
  onFold: () => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const mark = useMarkSize(18);
  const turns = useMarkSize(16);
  const rules = story(t, 'rules');

  return (
    <Card style={styles.when} testID="demo.automatic.preview.when">
      <CardHeading glyph="clock" title={story(t, 'whenItGoes')} />
      {whenItGoes(speech, setup, message).map((paragraph, at) => (
        <View key={paragraph}>
          {at > 0 && <Hairline inset={28} />}
          <View style={styles.fact}>
            <AtFirstLine on words={15} line={1.45} mark={mark}>
              <KitMark name={WHEN[message][at] ?? 'info'} size={mark} ink={INK2} weight={2.1} />
            </AtFirstLine>
            <Prose style={styles.grow}>{paragraph}</Prose>
          </View>
        </View>
      ))}
      <Hairline inset={28} />
      <Pressable
        onPress={onFold}
        style={({ pressed }) => [styles.rules, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={rules}
        accessibilityState={{ expanded: open }}
        testID="demo.automatic.preview.rules"
      >
        <KitMark name="info" size={mark} ink={tokens.colorAccent} weight={2.1} />
        <Words size={15} weight="semibold" ink={tokens.colorAccent} style={styles.grow}>
          {rules}
        </Words>
        <KitMark name={open ? 'up' : 'down'} size={turns} ink={tokens.colorAccent} weight={2.4} />
      </Pressable>
      {open && (
        <View ref={text} style={styles.rulesText} testID="demo.automatic.preview.rulesText">
          <Prose>{rulesWords(t, message)}</Prose>
          <Prose soft>{story(t, 'rulesReceipts')}</Prose>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  column: { gap: 12 },
  heading: { gap: 2 },
  why: { paddingHorizontal: 4 },
  tabs: { flexDirection: 'row', gap: 2, padding: 4 },
  tabsStacked: { flexDirection: 'column' },
  tab: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  tabShares: { flex: 1 },
  tabOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 2px rgba(20,22,28,0.06)' },
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 20, paddingHorizontal: 16 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  failed: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  when: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 6 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  rules: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rulesText: { gap: 8, paddingLeft: 28, paddingBottom: 12 },
});
