import { setStringAsync } from 'expo-clipboard';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Notice, PillButton } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { CalendarLayer, type LayerHandle } from './CalendarLayer.tsx';
import type { Speech } from './calendarSpeech.ts';
import type { Answer, SubscribeAt } from './calendarStates.ts';
import { ANSWERS_MS, HELD_MS } from './useCalendar.ts';

const FEED = 'https://soirely.app/api/calendar-feeds';
const LINKS = [
  `${FEED}/pV3kQ8sLm2Xr7TnB0cYw5Hd9JfAe4GuZ1oKi6bRtNqM.ics`,
  `${FEED}/Zt4bWq9Lr2Hk7Vx0Ns5Jd8Fc3Gm6Pa1YuEo4TiRyQwB.ics`,
] as const;

/** Whole points of it are what the sizes here are drawn at. */
const LINE = 1.44;

const IN = ['inName', 'inTimes', 'inVenue', 'inMilestones', 'inConsultations'] as const;
const OUT = ['outGuests', 'outClients', 'outContacts', 'outDietary', 'outMoney'] as const;

/** What the visit has found out about the link, which outlives the sheet. */
export interface Feed {
  read: Answer;
  tries: number;
  renewed: boolean;
}

export const feedOf = (link: Answer, at: SubscribeAt | null): Feed => ({
  read: link,
  tries: 0,
  renewed: at === 'renewed',
});

type Said = 'copied' | 'refused' | 'noApp' | 'renewed' | null;

function Line({
  glyph,
  words,
  strong = false,
}: {
  glyph: GlyphName;
  words: string;
  strong?: boolean;
}) {
  const mark = useMarkSize(18);

  return (
    <View style={styles.line}>
      <AtFirstLine on words={14.5} line={LINE} mark={mark}>
        <Glyph
          name={glyph}
          size={mark}
          ink={strong ? tokens.colorInk : tokens.colorInkSecondary}
          weight={2.2}
        />
      </AtFirstLine>
      <Words
        size={14.5}
        line={LINE}
        weight={strong ? 'semibold' : 'medium'}
        accessible
        style={styles.grow}
      >
        {words}
      </Words>
    </View>
  );
}

function List({
  title,
  items,
  within,
}: {
  title: string;
  items: readonly string[];
  within: boolean;
}) {
  const mark = useMarkSize(16);

  return (
    <View>
      <Words
        size={15}
        line={1.3}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.listTitle}
      >
        {title}
      </Words>
      {items.map((item) => (
        <View key={item} style={styles.item} accessible accessibilityLabel={item}>
          <AtFirstLine on words={14.5} line={LINE} mark={mark}>
            <Glyph
              name={within ? 'tick' : 'x'}
              size={mark}
              ink={within ? BOARD.colorDone : tokens.colorInkSecondary}
              weight={2.6}
            />
          </AtFirstLine>
          <Words size={14.5} line={LINE} style={styles.grow}>
            {item}
          </Words>
        </View>
      ))}
    </View>
  );
}

const Rule = () => <View style={styles.rule} />;

/** The reader's own link to this calendar, what it carries, and the way to make a new one. */
export function CalendarSubscribe({
  phone,
  upright,
  organisation,
  speech,
  at,
  refuses,
  feed,
  onFeed,
  onAppOpened,
  onClose,
}: {
  phone: boolean;
  upright: boolean;
  organisation: string;
  speech: Speech;
  /** Where a state opens it. */
  at: SubscribeAt;
  /** What this device will not do with the link. */
  refuses: 'copy' | 'app' | null;
  feed: Feed;
  onFeed: (change: Partial<Feed>) => void;
  onAppOpened: () => void;
  onClose: () => void;
}) {
  const { t, story } = speech;
  const big = useStacked();
  const layer = useRef<LayerHandle>(null);
  const notice = useRef<ViewInstance>(null);
  const [asking, setAsking] = useState(at === 'asked' || at === 'notReset');
  const [said, setSaid] = useState<Said>(
    at === 'copied' || at === 'refused' || at === 'noApp' || at === 'renewed' ? at : null,
  );
  const [answer, setAnswer] = useState(0);
  const [notReset, setNotReset] = useState(at === 'notReset');
  const [resetting, setResetting] = useState(false);
  const [aloud, setAloud] = useState<{ words: string; answer: number } | null>(null);
  useReadOut(aloud?.words ?? null, { answer: aloud?.answer });
  const wide = !phone;
  const across = wide && !big;
  const { read, tries } = feed;
  const url = LINKS[feed.renewed ? 1 : 0];

  useEffect(() => {
    if (read !== 'waits') return undefined;
    const wait = setTimeout(() => onFeed({ read: 'ready' }), tries === 0 ? HELD_MS : ANSWERS_MS);

    return () => clearTimeout(wait);
  }, [read, tries, onFeed]);

  useEffect(() => {
    if (answer > 0) layer.current?.show(notice.current);
  }, [answer]);

  const say = (words: string) => setAloud({ words, answer: Date.now() });
  const tell = (next: Said) => {
    setSaid(next);
    setAnswer((count) => count + 1);
  };
  const copy = () => {
    if (refuses === 'copy') {
      tell('refused');
      return;
    }
    setStringAsync(url).then(
      () => {
        tell('copied');
        say(t('calendarFeed.copiedAnnounce'));
      },
      () => tell('refused'),
    );
  };
  const openInApp = () => {
    if (refuses === 'app') tell('noApp');
    else onAppOpened();
  };
  const reset = () => {
    setResetting(true);
    setNotReset(false);
  };
  useEffect(() => {
    if (!resetting) return undefined;
    const wait = setTimeout(() => {
      setResetting(false);
      setAsking(false);
      setSaid('renewed');
      setAnswer((count) => count + 1);
      onFeed({ renewed: true, read: 'ready' });
      layer.current?.toTop();
    }, ANSWERS_MS);

    return () => clearTimeout(wait);
  }, [resetting, onFeed]);

  const close = () => {
    if (!resetting) onClose();
  };
  const framed = (title: string, short: string, children: ReactNode) => (
    <CalendarLayer
      key={title}
      ref={layer}
      title={phone ? short : title}
      said={title}
      width={upright ? 560 : 600}
      speech={speech}
      onClose={close}
      testID="calendar.feed"
    >
      <View style={[styles.body, phone && styles.bodyPhone]}>{children}</View>
    </CalendarLayer>
  );

  if (asking) {
    const keep = (
      <PillButton
        label={t('calendarFeed.keep')}
        off={resetting}
        tall
        wide={phone}
        onPress={() => {
          setAsking(false);
          say(t('calendarFeed.kept'));
        }}
        testID="calendar.feed.keep"
      />
    );
    const go = (
      <PillButton
        label={t('calendarFeed.reset')}
        kind="primary"
        off={resetting}
        wide={phone}
        onPress={reset}
        testID="calendar.feed.resetNow"
      />
    );

    return framed(
      t('calendarFeed.confirmTitle'),
      t('calendarFeed.confirmTitle'),
      <>
        <Words size={15.5} line={LINE} accessible>
          {t('calendarFeed.confirmBody')}
        </Words>
        {notReset && (
          <Notice
            kind="fail"
            words={t('calendarFeed.notReset')}
            quiet={at === 'notReset'}
            whole
            testID="calendar.feed.notReset"
          />
        )}
        <View style={phone ? styles.stack : styles.answers}>
          {phone ? go : keep}
          {phone ? keep : go}
        </View>
      </>,
    );
  }

  const linked = read === 'ready';
  const lists = (
    <View style={across ? styles.columns : styles.lists}>
      <View style={across && styles.most}>
        <List
          within
          title={t('calendarFeed.inTitle')}
          items={IN.map((key) => t(`calendarFeed.${key}`))}
        />
      </View>
      <View style={across && styles.less}>
        <List
          within={false}
          title={t('calendarFeed.outTitle')}
          items={OUT.map((key) => t(`calendarFeed.${key}`))}
        />
      </View>
    </View>
  );

  return framed(
    t('calendarFeed.title'),
    story('subscribe'),
    <>
      <Words size={15} line={LINE} ink={tokens.colorInkSecondary} accessible>
        {t('calendarFeed.intro', { organisation })}
      </Words>
      {read === 'waits' && (
        <Words size={15} line={LINE} weight="medium" ink={tokens.colorInkSecondary} accessible>
          {t('calendarFeed.loading')}
        </Words>
      )}
      {read === 'fails' && (
        <>
          <Notice
            kind="fail"
            words={t('calendarFeed.unreadable')}
            whole
            testID="calendar.feed.unreadable"
          />
          <View style={styles.start}>
            <PillButton
              label={t('calendarFeed.retry')}
              glyph="refresh"
              tight
              onPress={() => onFeed({ read: 'waits', tries: tries + 1 })}
              testID="calendar.feed.retry"
            />
          </View>
        </>
      )}
      {linked && (
        <>
          <View style={styles.linked}>
            <Words size={13} line={1.3} weight="semibold" ink={tokens.colorInkSecondary} accessible>
              {t('calendarFeed.linkLabel')}
            </Words>
            <View style={styles.link}>
              <Words
                size={14}
                line={LINE}
                weight="medium"
                selectable
                accessible
                testID="calendar.feed.url"
              >
                {url}
              </Words>
            </View>
          </View>
          {(said === 'renewed' || said === 'refused' || said === 'noApp') && (
            <View ref={notice} collapsable={false}>
              <Notice
                key={said}
                kind={said === 'renewed' ? 'done' : 'fail'}
                words={t(NOTE[said])}
                {...(answer === 0 ? { quiet: true } : { answer })}
                whole
                testID={`calendar.feed.${said}`}
              />
            </View>
          )}
          <Line strong glyph="shield" words={t('calendarFeed.private')} />
          <Line glyph="filter" words={story('showNote')} />
          <View style={across ? styles.pair : styles.stack}>
            <PillButton
              label={t(said === 'copied' ? 'calendarFeed.copied' : 'calendarFeed.copy')}
              kind="primary"
              glyph={said === 'copied' ? 'tick' : 'copy'}
              wide={!across}
              onPress={copy}
              testID="calendar.feed.copy"
            />
            <PillButton
              label={t('calendarFeed.openInApp')}
              glyph="calendar"
              tall
              wide={!across}
              onPress={openInApp}
              testID="calendar.feed.openInApp"
            />
          </View>
        </>
      )}
      <Rule />
      {lists}
      <Words size={14.5} line={LINE} ink={tokens.colorInkSecondary} accessible>
        {t('calendarFeed.access')}
      </Words>
      {linked && (
        <>
          <Rule />
          <View style={across ? styles.reset : styles.resetStacked}>
            <View style={[styles.resetWords, across && styles.grow]}>
              <Words size={15} line={1.3} weight="bold" accessible accessibilityRole="header">
                {t('calendarFeed.resetTitle')}
              </Words>
              <Words size={14.5} line={LINE} ink={tokens.colorInkSecondary} accessible>
                {t('calendarFeed.resetBody')}
              </Words>
            </View>
            <PillButton
              label={t('calendarFeed.resetOpen')}
              glyph="refresh"
              tight
              onPress={() => {
                setNotReset(false);
                setAsking(true);
              }}
              testID="calendar.feed.reset"
            />
          </View>
        </>
      )}
    </>,
  );
}

const NOTE = {
  renewed: 'calendarFeed.newLink',
  refused: 'calendarFeed.copyRefused',
  noApp: 'calendarFeed.noApp',
} as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  start: { alignItems: 'flex-start' },
  body: { gap: tokens.spaceLg },
  bodyPhone: { gap: tokens.spacePillEnd, paddingTop: tokens.spaceXs },
  line: { flexDirection: 'row', gap: tokens.spaceMd },
  linked: { gap: tokens.spaceXs },
  link: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(13,13,18,0.05)',
  },
  rule: { height: 1, backgroundColor: tokens.colorBorder },
  listTitle: { marginBottom: tokens.spaceXxs },
  item: { flexDirection: 'row', gap: tokens.spaceSm, paddingVertical: 3 },
  lists: { gap: tokens.spaceLg },
  columns: { flexDirection: 'row', gap: tokens.space3xl },
  most: { flex: 3, minWidth: 0 },
  less: { flex: 2, minWidth: 0 },
  stack: { gap: tokens.spaceSm },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  answers: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: tokens.spaceLg,
    marginTop: tokens.spaceXs,
  },
  reset: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXl },
  resetStacked: { alignItems: 'flex-start', gap: tokens.spaceXs },
  resetWords: { gap: tokens.spaceHair },
});
