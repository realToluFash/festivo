package expo.modules.sheetdragguard

import kotlin.math.abs

internal fun startsInDragStrip(localYPx: Float, viewTopPx: Int, stripHeightDp: Float, density: Float): Boolean =
  stripHeightDp > 0f && localYPx + viewTopPx in 0f..stripHeightDp * density

internal fun movesVertically(deltaXPx: Float, deltaYPx: Float, slopPx: Float): Boolean =
  abs(deltaYPx) > slopPx && abs(deltaYPx) > abs(deltaXPx)

private const val RELEASE_WINDOW_MS = 100L
private const val POINTER_STOPPED_MS = 40L

internal class SheetDragGesture(val x: Float, val y: Float, time: Long) {
  private data class Sample(val y: Float, val time: Long)

  private val samples = ArrayDeque<Sample>().apply { add(Sample(y, time)) }

  fun traceSamples(): String =
    samples.joinToString(" ") { "${it.time}:${it.y - y}" }

  fun record(y: Float, time: Long) {
    if (samples.last().time > time) return
    if (samples.last().time == time) samples.removeLast()
    samples.addLast(Sample(y, time))
    val oldestNeeded = time - RELEASE_WINDOW_MS - POINTER_STOPPED_MS
    while (samples.size > 2 && samples[1].time <= oldestNeeded) samples.removeFirst()
  }

  fun releaseSpeed(y: Float, time: Long): Float {
    record(y, time)
    // Android can repeat the last position at lift. Use its 40 ms stopped-pointer interval.
    val lastY = samples.last().y
    val lastMovement = samples.indexOfLast { it.y != lastY } + 1
    if (lastMovement == 0 || time - samples[lastMovement].time >= POINTER_STOPPED_MS) return 0f

    val last = samples[lastMovement]
    val startTime = maxOf(samples.first().time, last.time - RELEASE_WINDOW_MS)
    val firstIndex = samples.indexOfLast { it.time <= startTime }
    val first = samples[firstIndex]
    val next = samples[firstIndex + 1]
    val fraction = (startTime - first.time).toFloat() / (next.time - first.time)
    val startY = first.y + (next.y - first.y) * fraction
    return (last.y - startY) / (last.time - startTime)
  }
}
