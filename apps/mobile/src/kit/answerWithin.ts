export class NoAnswerInTime extends Error {
  constructor(readonly ms: number) {
    super(`No answer within ${ms} ms`);
    this.name = 'NoAnswerInTime';
  }
}

/** Gives up on a call that has not answered within `ms`: the call is aborted and the promise rejects with NoAnswerInTime, even when the transport ignores the abort. */
export async function answerWithin<T>(
  ms: number,
  send: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stop.abort();
      reject(new NoAnswerInTime(ms));
    }, ms);
  });

  try {
    return await Promise.race([send(stop.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}
