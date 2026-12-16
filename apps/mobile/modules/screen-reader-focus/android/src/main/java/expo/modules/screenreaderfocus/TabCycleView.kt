package expo.modules.screenreaderfocus

import android.content.Context
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import com.facebook.react.uimanager.util.ReactFindViewUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

class TabCycleView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal var cycle: TabCycle? = null

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val order = cycle
    if (order != null && order.move(this, findFocus(), event)) return true
    return super.dispatchKeyEvent(event)
  }
}

/** Use TabCycle when Tab order follows draw order. Use `useFocusChain` when the orders differ. */
internal class TabCycle(
  private val pageId: String,
  private val barId: String,
) {
  fun move(root: View, focused: View?, event: KeyEvent): Boolean {
    if (focused == null || event.keyCode != KeyEvent.KEYCODE_TAB || event.action != KeyEvent.ACTION_DOWN) return false
    val backward = event.hasModifiers(KeyEvent.META_SHIFT_ON)
    if (!backward && !event.hasNoModifiers()) return false

    val page = ReactFindViewUtil.findView(root, pageId) ?: return false
    val bar = ReactFindViewUtil.findView(root, barId) ?: return false
    val stops = buildList {
      addStops(page)
      addStops(bar)
    }
    val at = stops.indexOf(focused)
    if (at < 0 || stops.size < 2) return false

    val step = if (backward) -1 else 1
    return stops[Math.floorMod(at + step, stops.size)].requestFocus()
  }

  private fun MutableList<View>.addStops(view: View) {
    if (!view.isShown || view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return
    if (view.isFocusable && view.isEnabled && view !is ScrollView) add(view)
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) addStops(view.getChildAt(index))
    }
  }
}
