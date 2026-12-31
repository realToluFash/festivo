package expo.modules.turnhold

internal data class Sides(val landscape: Boolean, val left: Int, val right: Int)

internal class TurnHold(private val limitMillis: Long) {
  private var heldSince: Long? = null

  fun turned(nowMillis: Long) {
    heldSince = nowMillis
  }

  fun holds(window: Sides, page: Sides?, nowMillis: Long): Boolean {
    if (page == null || page == window) {
      heldSince = null
      return false
    }
    val since = heldSince ?: nowMillis.also { heldSince = it }
    return nowMillis - since < limitMillis
  }
}
