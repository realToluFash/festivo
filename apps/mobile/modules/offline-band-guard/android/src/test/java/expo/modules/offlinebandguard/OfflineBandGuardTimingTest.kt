package expo.modules.offlinebandguard

import com.facebook.react.uimanager.PointerEvents
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineBandGuardTimingTest {
  private val deadline = 1500L

  @Test
  fun holdsOnlyDownsThatStartedBeforeTheDeadline() {
    assertTrue(shouldHoldDown(deadline - 1, deadline))
    assertFalse(shouldHoldDown(deadline, deadline))
    assertFalse(shouldHoldDown(deadline + 1, deadline))
  }

  @Test
  fun releasesHitTestingAtTheDeadline() {
    assertEquals(PointerEvents.BOX_ONLY, guardPointerEventsAt(deadline - 1, deadline))
    assertEquals(PointerEvents.NONE, guardPointerEventsAt(deadline, deadline))
    assertEquals(PointerEvents.NONE, guardPointerEventsAt(deadline + 1, deadline))
  }

  @Test
  fun holdsTouchesBeforeTheDeadlineIsSet() {
    val now = deadline + 1

    assertTrue(shouldHoldDown(now, UNSET_GUARD_DEADLINE))
    assertEquals(PointerEvents.BOX_ONLY, guardPointerEventsAt(now, UNSET_GUARD_DEADLINE))
  }
}
