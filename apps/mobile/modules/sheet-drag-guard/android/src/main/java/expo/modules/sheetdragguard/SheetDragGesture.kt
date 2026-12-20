package expo.modules.sheetdragguard

import kotlin.math.abs

internal fun startsInDragStrip(localYPx: Float, viewTopPx: Int, stripHeightDp: Float, density: Float): Boolean =
  stripHeightDp > 0f && localYPx + viewTopPx in 0f..stripHeightDp * density

internal fun movesVertically(deltaXPx: Float, deltaYPx: Float, slopPx: Float): Boolean =
  abs(deltaYPx) > slopPx && abs(deltaYPx) > abs(deltaXPx)

private const val RELEASE_WINDOW_MS = 100L

internal class SheetDragGesture(val x: Float, val y: Float, time: Long) {
  private data class Sample(val y: Float, val time: Long)

  private val samples = ArrayDeque<Sample>().apply { add(Sample(y, time)) }

  fun record(y: Float, time: Long) {
    if (samples.last().time == time) samples.removeLast()
    samples.addLast(Sample(y, time))
    while (samples.size > 2 && samples[1].time <= time - RELEASE_WINDOW_MS) samples.removeFirst()
  }

  fun speed(): Float {
    if (samples.size < 2) return 0f
    val first = samples.first()
    val last = samples.last()
    val startTime = maxOf(first.time, last.time - RELEASE_WINDOW_MS)
    val next = samples[1]
    val fraction = (startTime - first.time).toFloat() / (next.time - first.time)
    val startY = first.y + (next.y - first.y) * fraction
    return (last.y - startY) / (last.time - startTime)
  }
}
