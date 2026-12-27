import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type KeptServiceTap,
  type ServiceTapRefused,
  type ServiceTapStore,
  asKeptServiceTaps,
} from '@soirely/api-client';

const KEPT = 'soirely.serviceTaps.';
const stores = new Map<string, ServiceTapStore>();

export const connectedNextTaps = new WeakSet<KeptServiceTap>();

export function givenTrayOwner(refusal: ServiceTapRefused): string | null {
  const line = refusal.lines[0];

  return line?.kind === 'trayNotYours' ? line.name : null;
}

export function replayRefusals(refused: readonly ServiceTapRefused[]) {
  return refused.flatMap((one) =>
    connectedNextTaps.has(one.tap) && givenTrayOwner(one) != null ? [] : one.lines,
  );
}

/** An event's service taps waiting to send, kept on the device so closing the app loses none (sc-4028). One store per event, shared by every view. */
export function storedServiceTaps(eventId: string): ServiceTapStore {
  let store = stores.get(eventId);

  if (store == null) {
    store = keptOnDevice(KEPT + eventId);
    stores.set(eventId, store);
  }

  return store;
}

function keptOnDevice(key: string): ServiceTapStore {
  let held: KeptServiceTap[] | null = null;

  return {
    load: async () => {
      if (held == null) {
        const raw = await AsyncStorage.getItem(key).catch(() => null);
        let parsed: unknown = null;

        try {
          parsed = raw == null ? null : JSON.parse(raw);
        } catch {
          parsed = null;
        }
        held ??= asKeptServiceTaps(parsed);
      }

      return [...held];
    },
    save: async (taps) => {
      held = [...taps];
      await (
        taps.length === 0
          ? AsyncStorage.removeItem(key)
          : AsyncStorage.setItem(key, JSON.stringify(taps))
      ).catch(() => undefined);
    },
  };
}
