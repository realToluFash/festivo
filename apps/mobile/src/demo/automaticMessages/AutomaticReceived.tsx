import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Card, MessageMark } from '../writeToGuests/WriteParts.tsx';
import { ORGANISATION } from '../writeToGuests/writeSample.ts';
import { INK2 } from './AutomaticParts.tsx';
import type { Rendered } from './automaticPreview.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { type Language, story } from './automaticWords.ts';

/** The message as it lands. Its buttons are pictures: a screen reader hears their words, and a press does nothing. */
export function Received({ rendered, language }: { rendered: Rendered; language: Language }) {
  return rendered.channel === 'email' ? (
    <Email rendered={rendered} language={language} />
  ) : (
    <Bubble rendered={rendered} language={language} />
  );
}

function Email({ rendered, language }: { rendered: Rendered; language: Language }) {
  const { t } = useWords();
  const stacked = useStacked();
  const mark = useMarkSize(16);
  const { subject, greeting, body, items, details, buttons, footer } = rendered;

  return (
    <Card style={styles.email} testID="demo.automatic.preview.message">
      <View style={styles.from}>
        <AtFirstLine on words={13} line={1.4} mark={mark}>
          <MessageMark name="email" size={mark} weight={2.1} />
        </AtFirstLine>
        <Words size={13} line={1.4} ink={INK2} accessible style={styles.shrink}>
          {t('eventMessages.emailFrom', { organisation: ORGANISATION })}
        </Words>
      </View>
      {subject != null && (
        <Words size={16} weight="bold" figures accessible accessibilityLanguage={language}>
          {subject}
        </Words>
      )}
      {greeting != null && <Theirs language={language}>{greeting}</Theirs>}
      <Theirs language={language}>{body}</Theirs>
      {items.length > 0 && (
        <View>
          {items.map((item) => (
            <Theirs key={item} language={language}>{`\u2022 ${item}`}</Theirs>
          ))}
        </View>
      )}
      {details.length > 0 && (
        <View style={styles.details}>
          {details.map(({ word, value }) => (
            <HeardAsOne
              key={word}
              said={`${word}: ${value}`}
              place={[styles.detail, stacked && styles.detailAlone]}
              accessibilityLanguage={language}
            >
              <Words size={13} line={1.4} weight="semibold" ink={INK2}>
                {word}
              </Words>
              <Words size={15} line={1.4} figures>
                {value}
              </Words>
            </HeardAsOne>
          ))}
        </View>
      )}
      <View style={styles.buttons}>
        {buttons.map((button) => (
          <View key={button} style={styles.button}>
            <Words
              size={15}
              line={1.25}
              weight="semibold"
              ink={tokens.colorInkOnDark}
              accessible
              accessibilityLanguage={language}
              style={styles.centred}
            >
              {button}
            </Words>
          </View>
        ))}
      </View>
      {footer != null && (
        <Words size={13} line={1.45} ink={INK2} accessible accessibilityLanguage={language}>
          {footer}
        </Words>
      )}
    </Card>
  );
}

function Theirs({ language, children }: { language: Language; children: string }) {
  return (
    <Words size={15} line={1.45} figures accessible accessibilityLanguage={language}>
      {children}
    </Words>
  );
}

function Bubble({ rendered, language }: { rendered: Rendered; language: Language }) {
  const { t } = useWords();
  const mark = useMarkSize(16);
  const { channel, body, stop, buttons } = rendered;
  const sms = channel === 'sms';

  return (
    <View style={styles.landed} testID="demo.automatic.preview.message">
      <View style={styles.by}>
        <MessageMark name={channel} size={mark} weight={2.1} />
        <Words size={13} ink={INK2} accessible>
          {t(sms ? 'eventMessages.sms' : 'eventMessages.whatsApp')}
        </Words>
      </View>
      <View style={styles.bubble}>
        <View style={styles.bubbleWords}>
          <Theirs language={language}>{stop == null ? body : `${body} ${stop}`}</Theirs>
        </View>
        {buttons.map((button) => (
          <View key={button} style={styles.reply}>
            {buttons.length === 1 && (
              <KitMark name="out" size={mark} ink={tokens.colorAccent} weight={2.2} />
            )}
            <Words
              size={15}
              line={1.25}
              weight="semibold"
              ink={tokens.colorAccent}
              accessible
              accessibilityLanguage={language}
              style={[styles.shrink, styles.centred]}
            >
              {button}
            </Words>
          </View>
        ))}
      </View>
      {sms && (
        <Words size={13} line={1.4} ink={INK2} accessible style={styles.edge}>
          {story(t, 'hiddenLinks')}
        </Words>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  centred: { textAlign: 'center' },
  edge: { paddingHorizontal: 4 },
  email: { gap: 10, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  from: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  details: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, marginRight: -12 },
  detail: { width: '50%', paddingRight: 12 },
  detailAlone: { width: '100%' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    minHeight: 40,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: tokens.colorAccent,
  },
  landed: { gap: 6 },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  bubbleWords: { paddingTop: 10, paddingBottom: 8, paddingHorizontal: 14 },
  reply: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: LOOK.hair,
  },
});
