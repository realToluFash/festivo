package expo.modules.screenreaderfocus

import android.content.Context
import android.graphics.Rect
import android.view.FocusFinder
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import androidx.core.view.ViewCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** A header at the top of a scroll view, which Shift-Tab leaves from the header's first control and Tab from the scroll view's last. React Native's ScrollView would look inside itself again, and go back to the header (sc-213938). */
class HeaderExitView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  init {
    // Tab past the last control is pressed outside this view, so its own dispatchKeyEvent never sees it.
    ViewCompat.addOnUnhandledKeyEventListener(this) { _, event -> leaveScroll(this, event) }
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit
}

private fun leaveScroll(header: ViewGroup, event: KeyEvent): Boolean {
  if (event.keyCode != KeyEvent.KEYCODE_TAB || event.action != KeyEvent.ACTION_DOWN) return false
  val backward = event.hasModifiers(KeyEvent.META_SHIFT_ON)
  if (!backward && !event.hasNoModifiers()) return false

  val scroll = generateSequence(header.parent) { it.parent }.firstOrNull { it is ScrollView } as? ScrollView ?: return false
  val focused = (if (backward) header else scroll).findFocus() ?: return false
  val window = header.rootView as? ViewGroup ?: return false
  val direction = if (backward) View.FOCUS_BACKWARD else View.FOCUS_FORWARD
  val next = FocusFinder.getInstance().findNextFocus(window, focused, direction) ?: return false
  if (next === focused || next.isInside(scroll)) return false

  if (!backward && clippedStopAfter(scroll, focused)?.requestFocus(direction) == true) return true
  return next.requestFocus(direction)
}

/** React Native's own search is the only one that finds a row its list has clipped away. Forward, it can answer with the header instead, and down never does. */
private fun clippedStopAfter(scroll: ScrollView, focused: View): View? {
  val passed = scroll.getFocusables(View.FOCUS_FORWARD).toSet()
  return sequenceOf(View.FOCUS_FORWARD, View.FOCUS_DOWN)
    .mapNotNull { scroll.focusSearch(focused, it) }
    .firstOrNull { it !in passed && it.isInside(scroll) && it.comesAfter(focused, scroll) }
}

private fun View.isInside(scroll: ScrollView) = generateSequence(parent) { it.parent }.any { it === scroll }

private fun View.comesAfter(other: View, scroll: ScrollView): Boolean {
  val here = boundsIn(scroll)
  val there = other.boundsIn(scroll)
  val sameRow = here.top < there.bottom && here.bottom > there.top
  return if (sameRow) here.left > there.left else here.top > there.top
}

private fun View.boundsIn(scroll: ScrollView) =
  Rect(0, 0, width, height).also { scroll.offsetDescendantRectToMyCoords(this, it) }
