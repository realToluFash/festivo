import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { QuietButton } from '../components/Buttons.tsx';
import { CodeBoxes, type CodeBoxesHandle } from '../steps/CodeBoxes.tsx';
import { Confirmed, Heading, Says } from '../steps/Lines.tsx';
import { tokens } from '../theme/tokens.ts';
import { DemoScreen, goBack, NavBar } from './DemoScreen.tsx';
import { SAMPLE } from './samples.ts';

const NEXT_STEP_MS = 500;

/** A sign-in's authenticator code: the email's own, and a door code's (sc-209382). */
export function AuthenticatorStep({
  title,
  intro,
  label,
  wrongWords,
  wrongAtStart = false,
  onPassed,
  onRecovery,
  onLost,
  onBack = goBack,
}: {
  title: string;
  intro: string;
  label: string;
  wrongWords: string;
  wrongAtStart?: boolean;
  onPassed: () => void;
  onRecovery: () => void;
  onLost: () => void;
  onBack?: () => void;
}) {
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(wrongAtStart);
  const [done, setDone] = useState(false);
  const boxes = useRef<CodeBoxesHandle>(null);
  const passed = useRef(onPassed);

  useEffect(() => {
    passed.current = onPassed;
  });

  useEffect(() => {
    if (!done) return undefined;
    const next = setTimeout(() => passed.current(), NEXT_STEP_MS);

    return () => clearTimeout(next);
  }, [done]);

  useEffect(() => {
    if (wrongAtStart) boxes.current?.refuse();
  }, [wrongAtStart]);

  function check(full: string): void {
    if (full !== SAMPLE.authenticator) {
      setWrong(true);
      boxes.current?.refuse();
      return;
    }
    setDone(true);
  }

  return (
    <DemoScreen nav={<NavBar onLeft={onBack} />}>
      <Heading title={title} intro={intro} />
      <View style={styles.boxes}>
        <CodeBoxes
          ref={boxes}
          label={label}
          value={code}
          onChange={(next) => {
            setCode(next);
            if (next !== '') setWrong(false);
          }}
          onFull={check}
          done={done}
          line={wrong && code === '' ? wrongWords : null}
          testID="demo.code"
        />
        {wrong && <Says words={wrongWords} />}
        {done && <Confirmed words="Signed in" />}
      </View>
      {!done && (
        <View style={styles.ways}>
          <QuietButton
            label="Use a recovery code instead"
            onPress={onRecovery}
            testID="demo.recovery"
          />
          <QuietButton label="Lost your authenticator?" onPress={onLost} testID="demo.lost" />
        </View>
      )}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  boxes: { marginTop: tokens.space4xl },
  ways: { marginTop: tokens.spaceLg, alignItems: 'flex-start' },
});
