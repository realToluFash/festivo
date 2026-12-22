package expo.modules.escapeasback

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EdgeSwipeTest {
  private val start = 10_000L

  @Test
  fun `waits for the Back while the swipe is under way`() {
    val swipe = EdgeSwipe()
    assertFalse(swipe.pending(start))
    swipe.started(start)
    assertTrue(swipe.pending(start + LATE - 1))
    assertFalse(swipe.pending(start + LATE))
  }

  @Test
  fun `waits only a moment once the touch is lifted`() {
    val swipe = EdgeSwipe()
    swipe.started(start)
    swipe.lifted(start + 120)
    assertTrue(swipe.pending(start + 120 + SETTLE - 1))
    assertFalse(swipe.pending(start + 120 + SETTLE))
  }

  @Test
  fun `never waits past the first limit however late the touch is lifted`() {
    val swipe = EdgeSwipe()
    swipe.started(start)
    swipe.lifted(start + LATE - 1)
    assertFalse(swipe.pending(start + LATE))
  }

  @Test
  fun `stops waiting once the Back comes`() {
    val swipe = EdgeSwipe()
    swipe.started(start)
    swipe.ended()
    assertFalse(swipe.pending(start + 1))
  }

  @Test
  fun `follows a choice the picker has already committed, while its window still passes Back on`() {
    assertTrue(swipeFollowsChoice(asks = true, passes = false, at = start + 500, choseAt = start))
    assertTrue(swipeFollowsChoice(asks = false, passes = true, at = start + 500, choseAt = start))
    assertFalse(swipeFollowsChoice(asks = false, passes = false, at = start + 500, choseAt = start))
  }

  @Test
  fun `follows no choice when none was made or it is a second old`() {
    assertFalse(swipeFollowsChoice(asks = true, passes = true, at = start, choseAt = NEVER))
    assertFalse(swipeFollowsChoice(asks = true, passes = true, at = start + LATE, choseAt = start))
  }

  @Test
  fun `takes only a touch in the system's gesture strips for a swipe`() {
    assertTrue(onSystemEdge(1f, width = 1080, left = 80, right = 80))
    assertTrue(onSystemEdge(1079f, width = 1080, left = 80, right = 80))
    assertFalse(onSystemEdge(540f, width = 1080, left = 80, right = 80))
    assertFalse(onSystemEdge(1f, width = 1080, left = 0, right = 0))
    assertFalse(onSystemEdge(1079f, width = 1080, left = 0, right = 0))
  }
}
