import type { DevicePush } from '../../kit/pushDevice.ts';

export type AlertAnswer = 'allow' | 'deny';

export interface PushHere {
  device: DevicePush;
  /** Whether the bell's Turn on push? card has had its answer on this device. */
  bellAnswered: boolean;
}

export function pushHereAt(device: DevicePush): PushHere {
  return { device, bellAnswered: device !== 'notAsked' };
}

export function turnOnPressed(here: PushHere): PushHere {
  return { ...here, bellAnswered: true };
}

/** Pressing Turn on push answers the bell's card whatever the alert says; the alert's answer is the device's. */
export function alertAnswered(answer: AlertAnswer): PushHere {
  return { device: answer === 'allow' ? 'allowed' : 'blocked', bellAnswered: true };
}

export function bellOffers(here: PushHere): boolean {
  return here.device === 'notAsked' && !here.bellAnswered;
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
