export class NoAnswerInTime extends Error {
  constructor(readonly ms: number) {
    super(`No answer within ${ms} ms`);
    this.name = 'NoAnswerInTime';
  }
}

// A deadline or caller abort signals the transport to stop and rejects this promise even if the
// transport ignores the abort. A deadline rejects with NoAnswerInTime.
export async function answerWithin<T>(
  ms: number,
  send: (signal: AbortSignal) => Promise<T>,
  { signal }: { signal?: AbortSignal } = {},
): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let removeAbortListener: (() => void) | undefined;

  try {
    return await new Promise<T>((resolve, reject) => {
      if (signal) {
        const abort = () => {
          reject(signal.reason ?? new Error('Request aborted'));
          stop.abort();
        };

        if (signal.aborted) {
          abort();
          return;
        }

        signal.addEventListener('abort', abort);
        removeAbortListener = () => signal.removeEventListener('abort', abort);
      }

      timer = setTimeout(() => {
        reject(new NoAnswerInTime(ms));
        stop.abort();
      }, ms);
      void send(stop.signal).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    removeAbortListener?.();
  }
}
