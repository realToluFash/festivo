package expo.modules.screenreaderfocus

import android.content.Context
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.ScrollView
import com.facebook.react.uimanager.util.ReactFindViewUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

class TabCycleView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal var cycle: TabCycle? = null
  internal var dockedPanelFocus: DockedPanelFocus? = null

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun dispatchKeyEvent(event: KeyEvent): Boolean =
    dispatchTabCycleKeyEvent(
      this, event, dockedPanelFocus?.let { appContext.currentActivity?.window }, dockedPanelFocus, cycle,
    ) { super.dispatchKeyEvent(event) }
}

internal inline fun dispatchTabCycleKeyEvent(
  root: ViewGroup,
  event: KeyEvent,
  window: Window?,
  dockedPanelFocus: DockedPanelFocus?,
  cycle: TabCycle?,
  dispatchToChildren: () -> Boolean,
): Boolean {
  val focused = root.findFocus()
  // The native click posts onPress to JS after this release. A Tab can arrive before JS runs it.
  if (window != null && focused != null) {
    dockedPanelFocus?.armOnConfirm(window, focused, event)
  }
  return cycle?.move(root, focused, event) == true || dispatchToChildren()
}

/** Use TabCycle when Tab order follows draw order. Use `useFocusChain` when the orders differ. */
internal class TabCycle(
  private val pageId: String,
  private val barId: String,
  private val skippedStopId: String? = null,
) {
  fun move(root: View, focused: View?, event: KeyEvent): Boolean {
    if (focused == null || event.keyCode != KeyEvent.KEYCODE_TAB || event.action != KeyEvent.ACTION_DOWN) return false
    val backward = event.hasModifiers(KeyEvent.META_SHIFT_ON)
    if (!backward && !event.hasNoModifiers()) return false

    val page = ReactFindViewUtil.findView(root, pageId) ?: return false
    val bar = ReactFindViewUtil.findView(root, barId) ?: return false
    val skippedStop = skippedStopId?.let { ReactFindViewUtil.findView(page, it) }
    val stops = buildList {
      addStops(page, skippedStop?.takeUnless { it === focused })
      addStops(bar)
    }
    val at = stops.indexOf(focused)
    if (at < 0 || stops.size < 2) return false

    val step = if (backward) -1 else 1
    return stops[Math.floorMod(at + step, stops.size)].requestFocus()
  }

  private fun MutableList<View>.addStops(view: View, skippedStop: View? = null) {
    if (!view.isShown || view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return
    if (view !== skippedStop && view.isFocusable && view.isEnabled && view !is ScrollView) add(view)
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) addStops(view.getChildAt(index), skippedStop)
    }
  }
}
