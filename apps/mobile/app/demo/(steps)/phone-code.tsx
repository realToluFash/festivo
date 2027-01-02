import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { QuietButton } from '../../../src/components/Buttons.tsx';
import { CodeBoxes, type CodeBoxesHandle } from '../../../src/steps/CodeBoxes.tsx';
import { AnswerInView } from '../../../src/components/Screen.tsx';
import { DemoScreen, NavBar } from '../../../src/demo/DemoScreen.tsx';
import { codeCase, NO_TEXT } from '../../../src/demo/numberNoText.ts';
import { PasteCode, usePasteCode } from '../../../src/demo/PasteCode.tsx';
import { signUpEndOf, signUpLanding } from '../../../src/demo/signUpEnd.ts';
import { useWhatsAppFails } from '../../../src/demo/useWhatsAppFails.ts';
import { Confirmed, Heading, Says } from '../../../src/steps/Lines.tsx';
import { minutesSeconds, RESEND_SECONDS } from '../../../src/steps/rules.ts';
import { SAMPLE } from '../../../src/demo/samples.ts';
import { useCountdown } from '../../../src/steps/useCountdown.ts';
import { tokens } from '../../../src/theme/tokens.ts';

type Given = {
  via?: string;
  phone?: string;
  end?: string;
  state?: string;
  from?: string;
};

export default function PhoneCode() {
  const params = useLocalSearchParams<Given>();

  return <Code key={params.state} params={params} />;
}

/** WhatsApp first, and by text on asking; the right code ends the flow on Home. */
function Code({ params }: { params: Given }) {
  const { t } = useTranslation();
  const finish = () => router.replace(signUpLanding(signUpEndOf(params.end)));
  const short = params.via === 'google' || params.via === 'apple';
  const sample = codeCase(params.state ?? '', params.phone ?? SAMPLE.phoneShown);
  const { phone } = sample;
  const [texted, setTexted] = useState(sample.sent === 'text');
  const { failed, sentAgain } = useWhatsAppFails(sample.fails);
  const [refused, setRefused] = useState<{ words: string } | null>(
    sample.refused == null ? null : { words: NO_TEXT[sample.refused] },
  );
  const textClosed = sample.text !== 'open';
  const offersText = !texted && !failed && sample.text !== 'closed' && refused == null;
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [done, setDone] = useState(false);
  const boxes = useRef<CodeBoxesHandle>(null);
  const { left, restart } = useCountdown(sample.refused === 'resend' ? 0 : RESEND_SECONDS);
  const paste = usePasteCode((found) => {
    setCode(found);
    setWrong(false);
    boxes.current?.focusChecked();
    check(found);
  });

  function refuse(words: string): void {
    setRefused({ words });
    boxes.current?.focusRefused();
  }

  function textInstead(): void {
    if (textClosed) return refuse(NO_TEXT.text);
    setTexted(true);
    restart(RESEND_SECONDS);
    boxes.current?.focus();
  }

  function sendAgain(): void {
    if (texted && textClosed) return refuse(NO_TEXT.resend);
    sentAgain();
    restart(RESEND_SECONDS);
  }

  function useAnother(): void {
    if (params.from === 'mobile' && router.canGoBack()) return router.back();
    router.replace({
      pathname: '/demo/mobile',
      params: { via: params.via ?? 'email', phone, end: signUpEndOf(params.end) },
    });
  }

  function check(full: string): void {
    if (full !== SAMPLE.code) {
      setWrong(true);
      boxes.current?.refuse();
      return;
    }
    setDone(true);
    setTimeout(() => finish(), 500);
  }

  return (
    <DemoScreen
      nav={
        <NavBar
          step={short ? [done ? 2.4 : 2, 2] : [done ? 4.4 : 4, 4]}
          right={{ label: t('steps.skip'), onPress: () => finish() }}
        />
      }
    >
      <Heading
        title={texted ? 'Check your messages' : 'Check WhatsApp'}
        {...(!failed && {
          intro: texted
            ? `We texted a code to ${phone}.`
            : `We sent a code to your WhatsApp on ${phone}.`,
        })}
      />
      {failed && <Says words={NO_TEXT.failed(phone)} />}
      <View style={styles.boxes}>
        <CodeBoxes
          ref={boxes}
          label="Code, 6 digits"
          value={code}
          onChange={(next) => {
            setCode(next);
            paste.typed();
            if (next !== '') setWrong(false);
          }}
          onFull={check}
          done={done}
          testID="demo.code"
        />
        {wrong && (
          <Says
            words={`That code does not match. Check the newest ${texted ? 'text' : 'WhatsApp message'} from Soirely and try again.`}
          />
        )}
        {done && <Confirmed words="Number confirmed" />}
        {!done && <PasteCode nothing={paste.nothing} onText={paste.onText} />}
      </View>
      {!done && (
        <View style={styles.ways}>
          {offersText && (
            <QuietButton label="Text it to me instead" onPress={textInstead} testID="demo.text" />
          )}
          <QuietButton
            label={left > 0 ? `Send a new code in ${minutesSeconds(left)}` : 'Send a new code'}
            off={left > 0}
            onPress={sendAgain}
            testID="demo.resend"
          />
          {refused != null && (
            <AnswerInView answer={refused}>
              <Says words={refused.words} attempt={refused} />
            </AnswerInView>
          )}
          {failed && (
            <>
              <QuietButton label={NO_TEXT.useAnother} onPress={useAnother} testID="demo.another" />
              <QuietButton label={NO_TEXT.carryOn} onPress={finish} testID="demo.carryOn" />
            </>
          )}
        </View>
      )}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  boxes: { marginTop: tokens.space4xl },
  ways: { marginTop: tokens.spaceLg, alignItems: 'flex-start' },
});
