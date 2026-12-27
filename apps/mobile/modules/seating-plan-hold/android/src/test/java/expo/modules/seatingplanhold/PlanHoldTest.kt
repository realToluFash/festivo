package expo.modules.seatingplanhold

import android.view.MotionEvent
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlanHoldTest {
  private val hold = PlanHold()

  @Test
  fun keepsTheScrollerOutWhileAFingerIsOnThePlan() {
    hold.touched(MotionEvent.ACTION_DOWN)
    hold.touched(MotionEvent.ACTION_MOVE)

    assertFalse(hold.passesUp(false))
    assertTrue(hold.passesUp(true))
  }

  @Test
  fun keepsHoldingWhenOneOfTwoFingersLifts() {
    hold.touched(MotionEvent.ACTION_DOWN)
    hold.touched(MotionEvent.ACTION_POINTER_DOWN)
    hold.touched(MotionEvent.ACTION_POINTER_UP)

    assertFalse(hold.passesUp(false))
  }

  @Test
  fun letsTheScrollerBackInOnceTheTouchEnds() {
    for (end in listOf(MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL)) {
      hold.touched(MotionEvent.ACTION_DOWN)
      hold.touched(end)

      assertTrue(hold.passesUp(false))
    }
  }
}
