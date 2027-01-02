import { api } from './api.ts';

const WORKER = '/push-worker.js';

/** Run on every signed-in load, not only after the ask: a push target ends with the session it was registered under. */
export async function subscribeWebPush(): Promise<void> {
  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    !('serviceWorker' in navigator) ||
    typeof PushManager === 'undefined'
  ) {
    return;
  }

  const key = base64UrlBytes(await api.webPushKey());
  if (key.length === 0) return;

  const registration = await activated(await navigator.serviceWorker.register(WORKER));
  let subscription = await registration.pushManager.getSubscription();

  if (subscription != null && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }

  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });

  const { endpoint, keys } = subscription.toJSON();
  if (endpoint == null || keys?.p256dh == null || keys.auth == null) return;

  await api.registerPushTarget({
    kind: 'web',
    address: endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  });
}

/** The Push API refuses to subscribe until the registration has an active worker, which a first visit has not yet (sc-119635). */
async function activated(
  registration: ServiceWorkerRegistration,
): Promise<ServiceWorkerRegistration> {
  const worker = registration.installing ?? registration.waiting;
  if (registration.active != null || worker == null) return registration;

  await new Promise<void>((resolve, reject) => {
    const changed = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;
      worker.removeEventListener('statechange', changed);
      if (worker.state === 'activated') resolve();
      else reject(new Error('The push worker did not start.'));
    };
    worker.addEventListener('statechange', changed);
  });

  return registration;
}

function base64UrlBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));

  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function sameKey(held: ArrayBuffer | null, key: Uint8Array): boolean {
  if (held == null) return false;
  const bytes = new Uint8Array(held);

  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}
