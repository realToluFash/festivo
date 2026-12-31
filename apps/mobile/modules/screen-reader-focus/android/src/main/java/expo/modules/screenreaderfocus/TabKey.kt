package expo.modules.screenreaderfocus

import android.view.KeyEvent
import android.view.View

/** The way a press of Tab or Shift-Tab moves focus, or null for any other key. */
internal fun KeyEvent.tabDirection(): Int? = when {
  keyCode != KeyEvent.KEYCODE_TAB || action != KeyEvent.ACTION_DOWN -> null
  hasNoModifiers() -> View.FOCUS_FORWARD
  hasModifiers(KeyEvent.META_SHIFT_ON) -> View.FOCUS_BACKWARD
  else -> null
}
