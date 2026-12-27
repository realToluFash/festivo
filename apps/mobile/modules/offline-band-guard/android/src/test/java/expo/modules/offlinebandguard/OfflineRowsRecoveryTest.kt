package expo.modules.offlinebandguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OfflineRowsRecoveryTest {
  @Test
  fun holdsRowsNearTheEndAndMidListByTheWholeLayoutChange() {
    for (offset in listOf(650, 1200, 1350)) {
      val offline = OfflineRowsPosition(top = 420, offset = offset)
      val onlineTop = 200

      assertEquals(offline.top - offset, onlineTop - offline.recoveredOffset(onlineTop)!!)
    }
  }

  @Test
  fun holdsRowsWhenTheBandAndSearchMessageWrap() {
    val offline = OfflineRowsPosition(top = 663, offset = 990)

    assertEquals(527, offline.recoveredOffset(200))
  }

  @Test
  fun stopsAtTheTopAndLeavesAnUnscrolledPageAlone() {
    assertEquals(0, OfflineRowsPosition(top = 420, offset = 100).recoveredOffset(200))
    assertNull(OfflineRowsPosition(top = 420, offset = 0).recoveredOffset(200))
    assertNull(OfflineRowsPosition(top = 420, offset = 100).recoveredOffset(420))
  }
}
