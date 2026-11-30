import type { CardLanguage } from '../night/lockCard.ts';

/** Push on this device, as the system answers it: never asked, allowed, or blocked (sc-113227). */
export type DeviceAsk = 'notAsked' | 'allowed' | 'blocked';

export type AlertAnswer = 'allow' | 'deny';

export interface PushHere {
  device: DeviceAsk;
  /** Whether the bell's Turn on push? card has had its answer on this device. */
  bellAnswered: boolean;
}

export type CardStep = 'turnOnPush' | 'openSettings' | null;

export function pushHereAt(device: DeviceAsk): PushHere {
  return { device, bellAnswered: device !== 'notAsked' };
}

/** Pressing Turn on push answers the bell's card whatever the alert says; the alert's answer is the device's. */
export function alertAnswered(answer: AlertAnswer): PushHere {
  return { device: answer === 'allow' ? 'allowed' : 'blocked', bellAnswered: true };
}

export function cardStep(device: DeviceAsk): CardStep {
  if (device === 'notAsked') return 'turnOnPush';

  return device === 'blocked' ? 'openSettings' : null;
}

/** The push switches stay the member's in every state; only a blocked device marks them so. */
export function switchesBlocked(device: DeviceAsk): boolean {
  return device === 'blocked';
}

export function bellOffers(here: PushHere): boolean {
  return here.device === 'notAsked' && !here.bellAnswered;
}

export const NOT_ASKED_KEYS = {
  line: 'notificationSettings.pushNotAsked',
  step: 'notificationSettings.turnOnPush',
} as const;

/** Proposed for [en] and [l10n] on sc-113227, beside the push-off line's own words in each language. */
export const NOT_ASKED_WORDS: Record<CardLanguage, { line: string; step: string }> = {
  en: {
    line: 'Push is not on for this device yet, so pushes will not reach you here.',
    step: 'Turn on push',
  },
  es: {
    line: 'Las notificaciones push aún no están activadas en este dispositivo, así que aquí no le llegarán.',
    step: 'Activar las notificaciones push',
  },
  fr: {
    line: 'Les notifications push ne sont pas encore activées sur cet appareil : elles ne vous parviendront pas ici.',
    step: 'Activer les notifications push',
  },
  pt: {
    line: 'As notificações push ainda não estão ativadas neste dispositivo, por isso não as vai receber aqui.',
    step: 'Ativar as notificações push',
  },
};

/** The proposed words to lay over a language, only where its catalogue has no word for the key yet. */
export function proposedWords(
  language: CardLanguage,
  settled: (key: string) => string | undefined,
): [string, string][] {
  return (['line', 'step'] as const)
    .filter((part) => settled(NOT_ASKED_KEYS[part]) == null)
    .map((part) => [NOT_ASKED_KEYS[part], NOT_ASKED_WORDS[language][part]]);
}

/** The system's own alert, as each platform words it; the demo shows it in English, the phone in its own language. */
export const SYSTEM_ALERT = {
  ios: {
    title: '“Soirely” Would Like to Send You Notifications',
    message:
      'Notifications may include alerts, sounds and icon badges. These can be configured in Settings.',
    deny: 'Don’t Allow',
    allow: 'Allow',
  },
  android: {
    title: 'Allow Soirely to send you notifications?',
    message: '',
    deny: 'Don’t allow',
    allow: 'Allow',
  },
} as const;
