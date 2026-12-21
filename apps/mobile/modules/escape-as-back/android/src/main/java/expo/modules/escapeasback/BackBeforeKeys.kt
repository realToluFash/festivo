package expo.modules.escapeasback

internal const val LATE = 1000L
internal const val SETTLE = 200L
internal const val NEVER = Long.MIN_VALUE / 2

internal fun asksAfterTap(asks: Boolean, at: Long, lastTap: Long) = asks && at - lastTap < LATE

internal fun heldBackDue(at: Long, now: Long) = at != NEVER && now - at < LATE

internal fun keysHideDeadline(choseAt: Long, now: Long) =
    (if (choseAt == NEVER) now else choseAt) + LATE - SETTLE

internal enum class AfterChoice { HOLD, PASS }

/** A Back right after a choice waits for JS to close the picker; any other goes on at once (qa #200104). */
internal fun backAfterChoice(asks: Boolean, at: Long, choseAt: Long) =
    if (asksAfterTap(asks, at, choseAt)) AfterChoice.HOLD else AfterChoice.PASS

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
