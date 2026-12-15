package expo.modules.screenreaderfocus

import android.graphics.Rect
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.R
import com.facebook.react.bridge.UIManager
import com.facebook.react.bridge.UIManagerListener
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.uimanager.IllegalViewOperationException
import com.facebook.react.uimanager.util.ReactFindViewUtil

@OptIn(UnstableReactNativeAPI::class)
internal class ListFocusHandoff : UIManagerListener {
  private data class ListSections(val sourceId: String, val destinationId: String)
  private data class Handoff(val root: View, val destinationId: String, val rowId: String)

  private val lists = mutableMapOf<Int, ListSections>()
  private var pending: Handoff? = null

  fun watch(tag: Int, sourceId: String, destinationId: String) {
    lists[tag] = ListSections(sourceId, destinationId)
  }

  fun unwatch(tag: Int) {
    lists.remove(tag)
  }

  override fun willMountItems(uiManager: UIManager) {
    pending = lists.entries.firstNotNullOfOrNull { (tag, sections) ->
      val root = try {
        uiManager.resolveView(tag)
      } catch (_: IllegalViewOperationException) {
        null
      } ?: return@firstNotNullOfOrNull null
      if (!root.hasWindowFocus() || !root.isShown) return@firstNotNullOfOrNull null
      if (!FocusKeeper.talkBackOn(root.context)) return@firstNotNullOfOrNull null
      val source = ReactFindViewUtil.findView(root, sections.sourceId)
      val row = source?.let { FocusKeeper.focusedIn(it) }
      val key = row?.getTag(R.id.react_test_id) as? String
      key?.let { Handoff(root, sections.destinationId, it) }
    }
  }

  override fun didMountItems(uiManager: UIManager) {
    val (root, destinationId, rowId) = pending ?: return
    pending = null
    if (!root.hasWindowFocus() || !root.isShown) return
    val destination = ReactFindViewUtil.findView(root, destinationId) ?: return
    val row = destination.findViewWithTag<View>(rowId) ?: return
    if (row.isShown && !row.createAccessibilityNodeInfo().isAccessibilityFocused) {
      val bounds = Rect()
      row.getDrawingRect(bounds)
      row.requestRectangleOnScreen(bounds, true)
      row.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
    }
  }

  override fun willDispatchViewUpdates(uiManager: UIManager) = Unit
  override fun didDispatchMountItems(uiManager: UIManager) = Unit
  override fun didScheduleMountItems(uiManager: UIManager) = Unit
}
