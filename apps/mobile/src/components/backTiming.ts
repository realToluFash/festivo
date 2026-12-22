let logTiming: ((event: string) => void) | undefined;

export function setBackTimingLogger(logger: (event: string) => void): void {
  logTiming = logger;
}

export function markBackTiming(event: string): void {
  logTiming?.(event);
}
