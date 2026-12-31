/** Expo Go has no EscapeAsBack to hide the Android keyboard on Back (sc-194920). */
export function backDropsKeys({
  android,
  nativeBack,
  keysUp,
}: {
  android: boolean;
  nativeBack: boolean;
  keysUp: boolean;
}): boolean {
  return android && !nativeBack && keysUp;
}
