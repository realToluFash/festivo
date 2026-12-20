package expo.modules.sheetdragguard

import kotlin.math.abs

internal fun startsInDragStrip(localYPx: Float, viewTopPx: Int, stripHeightDp: Float, density: Float): Boolean =
  stripHeightDp > 0f && localYPx + viewTopPx <= stripHeightDp * density

internal fun releasesOnRise(deltaXPx: Float, deltaYPx: Float, touchSlopDp: Float, density: Float): Boolean {
  val risePx = -deltaYPx
  return risePx > touchSlopDp * density && risePx > abs(deltaXPx)
}
