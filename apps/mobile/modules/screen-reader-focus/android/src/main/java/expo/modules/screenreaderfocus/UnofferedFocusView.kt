package expo.modules.screenreaderfocus

import android.content.Context
import android.os.Build
import android.view.FocusFinder
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import com.facebook.react.uimanager.util.ReactFindViewUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Out of touch mode, Android focuses any control that turns focusable while nothing has focus, and React Native's ScrollView jumps to it (sc-214644). Tab, TalkBack and requestFocus still reach what is inside. */
class UnofferedFocusView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /** When set, Tab follows the order the page is written in, what is inside the view with this native id first. */
  internal var headId: String? = null

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun focusableViewAvailable(v: View) = Unit

  /** The page's scroll view keeps the focus while the page loads, and Android would shade all of it (sc-217674). Android decides on the shade after this call. */
  override fun requestChildFocus(child: View?, focused: View?) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focused is ScrollView) {
      focused.defaultFocusHighlightEnabled = false
    }
    super.requestChildFocus(child, focused)
  }

  /** React Native mounts a view that only has a testID or a background beside its children. One as tall as the page makes Android take every control for a single row, sorted by left edge and width (sc-217675). */
  override fun addFocusables(views: ArrayList<View>, direction: Int, focusableMode: Int) {
    val head = headId
    if (head == null || (direction != View.FOCUS_FORWARD && direction != View.FOCUS_BACKWARD)) {
      return super.addFocusables(views, direction, focusableMode)
    }

    val found = ArrayList<View>()
    super.addFocusables(found, direction, focusableMode)
    val stops = buildList { addAsWritten(this@UnofferedFocusView, found.toSet()) }
    val top = ReactFindViewUtil.findView(this, head)
    val (first, rest) = stops.partition { top != null && it.isWithin(top) }
    views.addAll(first + rest)
  }

  /** React Native's ScrollView looks inside itself again when the next stop is outside it, so Shift-Tab would never reach the header. */
  override fun dispatchKeyEvent(event: KeyEvent): Boolean =
    super.dispatchKeyEvent(event) || (headId != null && moveOn(event))

  private fun moveOn(event: KeyEvent): Boolean {
    val direction = event.tabDirection() ?: return false
    val focused = findFocus() ?: return false
    val window = rootView as? ViewGroup ?: return false
    val next = FocusFinder.getInstance().findNextFocus(window, focused, direction) ?: return false

    return next !== focused && next.requestFocus(direction)
  }
}

private fun MutableList<View>.addAsWritten(view: View, stops: Set<View>) {
  if (view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return
  if (view in stops) add(view)
  if (view is ViewGroup) {
    for (index in 0 until view.childCount) addAsWritten(view.getChildAt(index), stops)
  }
}

private fun View.isWithin(holder: View) = generateSequence<Any>(this) { (it as? View)?.parent }.any { it === holder }
