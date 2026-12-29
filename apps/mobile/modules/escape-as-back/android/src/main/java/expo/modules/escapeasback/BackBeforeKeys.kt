package expo.modules.escapeasback

internal const val LATE = 1000L
internal const val SETTLE = 200L
internal const val NEVER = Long.MIN_VALUE / 2

internal fun asksAfterTap(asks: Boolean, at: Long, lastTap: Long) = asks && at - lastTap < LATE

internal fun shouldDeliverPickerBack(backAt: Long, choseAt: Long, now: Long) =
    backAt != NEVER && (choseAt != NEVER || now - backAt < LATE)

internal fun keysHideDeadline(choseAt: Long, now: Long) =
    (if (choseAt == NEVER) now else choseAt) + LATE - SETTLE

internal enum class AfterChoice { HOLD, PASS }

/** A Back right after a choice waits for JS to close the picker; any other goes on at once (qa #200104). */
internal fun backAfterChoice(asks: Boolean, at: Long, choseAt: Long) =
    if (asksAfterTap(asks, at, choseAt)) AfterChoice.HOLD else AfterChoice.PASS

/**
 * When a tap chose from the picker, for a Back that reaches the window before JS has read it. Only a finished
 * tap ends it: an edge swipe touches the window before Android claims it as Back and cancels the touch, so a
 * choice forgotten as a touch lands is gone when that Back comes (qa #200482).
 */
internal class LastChoice {
  var at = NEVER
    private set

  private var backHeld = false

  var accepted = false
    private set

  fun chose(at: Long) {
    this.at = at
    backHeld = false
    accepted = false
  }

  fun forget() = chose(NEVER)

  fun accept() {
    accepted = true
  }

  /** Holds one Back per choice; a second goes on at once. */
  fun holdsBack(asks: Boolean, now: Long): Boolean {
    if (backHeld || backAfterChoice(asks, now, at) == AfterChoice.PASS) return false
    backHeld = true
    return true
  }
}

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
