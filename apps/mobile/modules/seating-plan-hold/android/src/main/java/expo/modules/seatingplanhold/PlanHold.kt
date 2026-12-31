package expo.modules.seatingplanhold

import android.view.MotionEvent

internal class PlanHold {
  private var held = false

  fun touched(action: Int) {
    when (action) {
      MotionEvent.ACTION_DOWN -> held = true
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> held = false
    }
  }

  // React Native can release the last gesture's responder after the next finger is down.
  fun passesUp(disallowIntercept: Boolean): Boolean = disallowIntercept || !held
}
