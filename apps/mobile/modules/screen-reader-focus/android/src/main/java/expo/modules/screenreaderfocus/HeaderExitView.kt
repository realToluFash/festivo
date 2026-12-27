package expo.modules.screenreaderfocus

import android.content.Context
import android.view.FocusFinder
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** A header at the top of a scroll view, which Shift-Tab leaves from its first control. React Native's ScrollView would look inside itself again, and go round the header (sc-213938). */
class HeaderExitView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun dispatchKeyEvent(event: KeyEvent): Boolean =
    super.dispatchKeyEvent(event) || leaveScrollBackward(this, event)
}

internal fun leaveScrollBackward(header: ViewGroup, event: KeyEvent): Boolean {
  if (event.keyCode != KeyEvent.KEYCODE_TAB || event.action != KeyEvent.ACTION_DOWN) return false
  if (!event.hasModifiers(KeyEvent.META_SHIFT_ON)) return false

  val focused = header.findFocus() ?: return false
  val scroll = generateSequence(header.parent) { it.parent }.firstOrNull { it is ScrollView } ?: return false
  val window = header.rootView as? ViewGroup ?: return false
  val previous = FocusFinder.getInstance().findNextFocus(window, focused, View.FOCUS_BACKWARD) ?: return false
  if (previous === focused || generateSequence(previous.parent) { it.parent }.any { it === scroll }) return false

  return previous.requestFocus(View.FOCUS_BACKWARD)
}
