package expo.modules.escapeasback

/** The nativeID a picker's choice row carries, as `PICKER_CHOICE` in apps/mobile/src/components/pickerChoice.ts. */
internal const val PICKER_CHOICE = "pickerChoice"

/**
 * Whether a touch is a tap on a picker's choice, known as it lands rather than after JS reads it: on API 37
 * an edge swipe that came first was the keys', or reached JS ahead of the tap (sc-199003). One pointer,
 * within touch slop from first to last, and on a choice both as it goes down and as it lifts.
 */
internal class ChoiceTap(private val slop: Float) {
  private var downX = 0f
  private var downY = 0f
  private var armed = false

  fun down(x: Float, y: Float, onChoice: Boolean, asks: Boolean) {
    downX = x
    downY = y
    armed = onChoice && asks
  }

  fun moved(x: Float, y: Float) {
    if (armed && !withinSlop(x, y)) armed = false
  }

  /** A second pointer or a cancelled touch is no tap. */
  fun drop() {
    armed = false
  }

  fun up(x: Float, y: Float, onChoice: Boolean, asks: Boolean): Boolean {
    moved(x, y)
    val tap = armed && onChoice && asks
    armed = false
    return tap
  }

  private fun withinSlop(x: Float, y: Float): Boolean {
    val dx = x - downX
    val dy = y - downY
    return dx * dx + dy * dy <= slop * slop
  }
}
