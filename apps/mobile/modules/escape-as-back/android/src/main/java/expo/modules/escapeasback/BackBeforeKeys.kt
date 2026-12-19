package expo.modules.escapeasback

internal const val LATE = 1000L

internal fun asksAfterTap(asks: Boolean, at: Long, lastTap: Long) = asks && at - lastTap < LATE

/**
 * Whether this view hears a Back before the field's keys spend it: one pressed hard after a tap while the
 * keys are up and the screen asks, and the rest of a Back it already took that way (qa2 #194827).
 */
internal fun backBeforeKeys(
  pressed: Boolean,
  at: Long,
  keysUp: Boolean,
  asks: Boolean,
  lastTap: Long,
  takenToScreen: Boolean,
) = takenToScreen || (pressed && keysUp && asksAfterTap(asks, at, lastTap))
