export function traceConversationLanding(
  event: string,
  values: Record<string, number | boolean | string | null> = {},
): void {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  // eslint-disable-next-line no-console
  console.log(
    '[sc-46343 landing]',
    JSON.stringify({ ms: Math.round(performance.now()), event, ...values }),
  );
}
