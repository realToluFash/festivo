package expo.modules.sheetdragguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SheetDragGestureTest {
  @Test
  fun `includes both edges of the strip after applying the offset and density`() {
    assertTrue(startsInDragStrip(60f, 28, 44f, 2f))
    assertFalse(startsInDragStrip(61f, 28, 44f, 2f))
    assertTrue(startsInDragStrip(0f, 0, 44f, 2f))
    assertFalse(startsInDragStrip(-1f, 0, 44f, 2f))
    assertFalse(startsInDragStrip(0f, 0, 0f, 2f))
  }

  @Test
  fun `requires a dominant vertical move beyond the scaled touch slop`() {
    assertFalse(movesVertically(0f, -16f, 16f))
    assertFalse(movesVertically(0f, 15f, 16f))
    assertFalse(movesVertically(24f, 24f, 16f))
    assertFalse(movesVertically(25f, -24f, 16f))
    assertTrue(movesVertically(0f, 17f, 16f))
    assertTrue(movesVertically(-23f, -24f, 16f))
  }

  @Test
  fun `matches JavaScript release speeds for the same samples`() {
    val fixture = requireNotNull(javaClass.getResourceAsStream("/sheet-drag-speed.csv"))
    for (line in fixture.bufferedReader().use { it.readLines() }.drop(1)) {
      val columns = line.split(',')
      val samples = columns.drop(2).map { position ->
        val (time, y) = position.split(':')
        time.toLong() to y.toFloat()
      }
      val (startTime, startY) = samples.first()
      val drag = SheetDragGesture(0f, startY, startTime)
      for ((time, y) in samples.drop(1).dropLast(1)) drag.record(y, time)
      val (liftTime, liftY) = samples.last()
      assertEquals(columns[0], columns[1].toFloat(), drag.releaseSpeed(liftY, liftTime), 0.001f)
    }
  }
}
