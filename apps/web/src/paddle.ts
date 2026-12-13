import { config } from './config.ts';

const CDN_SCRIPT = 'https://cdn.paddle.com/paddle/v2/paddle.js';

interface PaddleEvent {
  name?: string;
}

interface PaddleJs {
  Environment: { set: (environment: 'sandbox') => void };
  Initialize: (options: { token: string; eventCallback: (event: PaddleEvent) => void }) => void;
  Checkout: { open: (options: { transactionId: string }) => void };
}

declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}

let ready: Promise<PaddleJs> | null = null;
let closed: (() => void) | null = null;
let completed: (() => void) | null = null;

function loaded(token: string, source: string): Promise<PaddleJs> {
  ready ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = source;
    script.async = true;
    script.onload = () => {
      const paddle = window.Paddle;
      if (paddle == null) {
        reject(new Error('Paddle.js loaded with no Paddle.'));
        return;
      }
      if (token.startsWith('test_')) paddle.Environment.set('sandbox');
      paddle.Initialize({
        token,
        eventCallback: (event) => {
          if (event.name === 'checkout.completed') {
            const paid = completed;
            completed = null;
            paid?.();
          }
          if (event.name !== 'checkout.closed') return;
          const then = closed;
          closed = null;
          then?.();
        },
      });
      resolve(paddle);
    };
    script.onerror = () => reject(new Error('Paddle.js did not load.'));
    document.head.append(script);
  }).catch((error: unknown) => {
    ready = null;
    throw error;
  });

  return ready;
}

/** Opens the provider's hosted page over this one for a transaction the API made (sc-3933); `onClosed` runs when it is closed, `onCompleted` once it is paid. */
export async function openHostedCheckout(
  transactionId: string,
  onClosed: () => void,
  onCompleted?: () => void,
): Promise<void> {
  const token = config().paddleClientToken;
  if (token == null) throw new Error('No Paddle client token is configured.');

  const paddle = await loaded(token, config().paddleScriptUrl ?? CDN_SCRIPT);
  closed = onClosed;
  completed = onCompleted ?? null;
  paddle.Checkout.open({ transactionId });
}
