package expo.modules.turnhold

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TurnHoldTest {
  private val portrait = Sides(landscape = false, left = 0, right = 0)
  private val left = Sides(landscape = true, left = 142, right = 0)
  private val right = Sides(landscape = true, left = 0, right = 142)
  private val hold = TurnHold(limitMillis = 1500)

  @Test
  fun drawsAtOnceWhileThePageFitsTheWindow() {
    assertFalse(hold.holds(portrait, portrait, 0))
    assertFalse(hold.holds(left, left, 10))
  }

  @Test
  fun drawsBeforeThePageHasReportedItsSides() {
    assertFalse(hold.holds(left, null, 0))
  }

  @Test
  fun holdsATurnUntilThePageHasTheNewSides() {
    assertTrue(hold.holds(left, portrait, 0))
    assertTrue(hold.holds(left, portrait, 700))
    assertFalse(hold.holds(left, left, 716))
  }

  @Test
  fun holdsATurnFromOneLandscapeToTheOther() {
    assertTrue(hold.holds(right, left, 0))
    assertFalse(hold.holds(right, right, 300))
  }

  @Test
  fun holdsATurnThatMovesNoSideInset() {
    assertTrue(hold.holds(Sides(landscape = true, left = 0, right = 0), portrait, 0))
  }

  @Test
  fun givesUpAtTheLimitAndStaysOpenUntilThePageCatchesUp() {
    assertTrue(hold.holds(left, portrait, 0))
    assertTrue(hold.holds(right, portrait, 1499))
    assertFalse(hold.holds(right, portrait, 1500))
    assertFalse(hold.holds(left, portrait, 1600))
    assertFalse(hold.holds(left, left, 1700))
    assertTrue(hold.holds(portrait, left, 1800))
  }

  @Test
  fun countsTheLimitFromTheTurnNotTheFirstDraw() {
    hold.turned(0)
    assertTrue(hold.holds(left, portrait, 900))
    assertFalse(hold.holds(left, portrait, 1500))
  }

  @Test
  fun holdsANewTurnAfterGivingUpOnTheLast() {
    assertTrue(hold.holds(left, portrait, 0))
    assertFalse(hold.holds(left, portrait, 1500))
    hold.turned(2000)
    assertTrue(hold.holds(right, portrait, 2100))
    assertFalse(hold.holds(right, portrait, 3500))
  }
}
