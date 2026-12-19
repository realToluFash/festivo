package expo.modules.sheetdragguard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SheetDragGestureTest {
  @Test
  fun `includes the bottom edge of the strip after applying the offset and density`() {
    assertTrue(startsInDragStrip(60f, 28, 44f, 2f))
    assertFalse(startsInDragStrip(61f, 28, 44f, 2f))
  }

  @Test
  fun `a zero height disables the strip`() {
    assertFalse(startsInDragStrip(0f, 0, 0f, 2f))
  }

  @Test
  fun `releases on an upward move beyond the scaled touch slop`() {
    assertFalse(releasesOnRise(0f, -15f, 8f, 2f))
    assertFalse(releasesOnRise(0f, -16f, 8f, 2f))
    assertTrue(releasesOnRise(0f, -17f, 8f, 2f))
  }

  @Test
  fun `holds on a downward or predominantly horizontal move`() {
    assertFalse(releasesOnRise(0f, 24f, 8f, 2f))
    assertFalse(releasesOnRise(25f, -24f, 8f, 2f))
    assertFalse(releasesOnRise(-24f, -24f, 8f, 2f))
    assertTrue(releasesOnRise(-23f, -24f, 8f, 2f))
  }
}
