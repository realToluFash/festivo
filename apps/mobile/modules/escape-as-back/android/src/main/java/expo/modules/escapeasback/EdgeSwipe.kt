package expo.modules.escapeasback

/**
 * Android drops a Back whose window loses focus before the swipe ends, so a picker that is leaving keeps its
 * focus while this is pending (qa #200840). The Back comes after the touch is lifted or taken from the window.
 */
internal class EdgeSwipe {
  private var until = NEVER

  fun started(at: Long) {
    until = at + LATE
  }

  fun lifted(at: Long) {
    until = minOf(until, at + SETTLE)
  }

  fun ended() {
    until = NEVER
  }

  fun pending(now: Long) = now < until
}

/** The insets are where a system Back swipe can start; button navigation has none. */
internal fun onSystemEdge(x: Float, width: Int, left: Int, right: Int) = x < left || x >= width - right
