import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';

import { toastLeft } from '../kit/toastLeft.ts';
import { glide } from '../motion.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { useReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

/** With a screen reader on it stays until closed, and it waits while touched, so nobody loses Undo reaching for it. */
export function Toast({
  words,
  onUndo,
  action,
  onClose,
  since,
  resumed = false,
  onShown,
}: {
  words: string;
  onUndo?: () => void;
  /** The one step the toast offers in Undo's place, such as Mark as invited after Link copied (sc-55558). */
  action?: ToastAction | null | undefined;
  onClose: () => void;
  /** When it first showed: a toast drawn again in another layer keeps the lifetime it had left. */
  since?: number | undefined;
  /** Already shown and read out once, so it is drawn in place and not read again (sc-186625). */
  resumed?: boolean | undefined;
  onShown?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const step = action ?? (onUndo == null ? null : { label: t('toast.undo'), onPress: onUndo });
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(resumed ? 1 : 0));
  const [rise] = useState(() => new Animated.Value(resumed ? 0 : tokens.motionRise));
  const held = useRef(false);
  const close = useRef(onClose);
  const firstShown = useRef(onShown);

  useReadOut(words, { quietAtMount: resumed });

  useEffect(() => {
    firstShown.current?.();
  }, []);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (reduced) rise.setValue(0);
    const run = Animated.parallel([
      glide(shown, 1, tokens.motionBase),
      glide(rise, 0, tokens.motionBase),
    ]);
    run.start();
    return () => run.stop();
  }, [reduced, rise, shown]);

  useEffect(() => {
    let answered = false;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (on) held.current = true;
      })
      .finally(() => {
        answered = true;
      });
    let left = toastLeft(tokens.toastLifetime, since, Date.now());
    const tick = 250;
    const timer = setInterval(() => {
      if (!answered || held.current) return;
      left -= tick;
      if (left <= 0) close.current();
    }, tick);

    return () => clearInterval(timer);
  }, [since]);

  return (
    <Animated.View
      style={[styles.toast, { opacity: shown, transform: [{ translateY: rise }] }]}
      onTouchStart={() => {
        held.current = true;
      }}
      onTouchEnd={() => {
        held.current = false;
      }}
    >
      <View style={styles.words}>
        <Text size={tokens.typeBodyPhone.size} style={styles.onDark}>
          {words}
        </Text>
      </View>
      {step != null && (
        <Pressable
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole="button"
          onPress={() => {
            step.onPress();
            onClose();
          }}
        >
          <Text
            size={tokens.typeButton.size}
            weight="semibold"
            style={[styles.onDark, styles.undo]}
          >
            {step.label}
          </Text>
        </Pressable>
      )}
      <Pressable
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('toast.close')}
        onPress={onClose}
      >
        <Text size={tokens.typeButton.size} style={styles.onDark} accessible={false}>
          ×
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceXs,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInk,
    ...(Platform.OS === 'ios'
      ? tokens.elevationNative.toast.ios
      : tokens.elevationNative.toast.android),
  },
  words: { flex: 1, minWidth: 0 },
  onDark: { color: tokens.colorInkOnDark },
  undo: { textDecorationLine: 'underline' },
  action: {
    minWidth: tokens.sizeHit,
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
  },
  pressed: { opacity: tokens.opacityPressed },
});
