package expo.modules.screenreaderfocus

import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.R
import com.facebook.react.bridge.UIManager
import com.facebook.react.bridge.UIManagerListener
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.uimanager.IllegalViewOperationException
import com.facebook.react.uimanager.util.ReactFindViewUtil

@OptIn(UnstableReactNativeAPI::class)
internal class ListFocusHandoff : UIManagerListener {
  private data class ListSections(val ids: List<String>, val rowPrefix: String, val titleId: String)
  private data class Handoff(
    val root: View,
    val sections: ListSections,
    val sourceIndex: Int,
    val rowId: String,
    val precedingRowIds: List<String>,
  )

  private val lists = mutableMapOf<Int, ListSections>()
  private var pending: Handoff? = null

  fun watch(tag: Int, sectionIds: List<String>, rowPrefix: String, titleId: String) {
    lists[tag] = ListSections(sectionIds, rowPrefix, titleId)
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
      sections.ids.withIndex().firstNotNullOfOrNull { (index, sectionId) ->
        val source = ReactFindViewUtil.findView(root, sectionId) ?: return@firstNotNullOfOrNull null
        val focused = FocusKeeper.focusedIn(source) ?: return@firstNotNullOfOrNull null
        val rowId = rowId(focused, sections.rowPrefix) ?: return@firstNotNullOfOrNull null
        val before = rowsIn(source, sections.rowPrefix).keys.takeWhile { it != rowId }
        Handoff(root, sections, index, rowId, before)
      }
    }
  }

  override fun didMountItems(uiManager: UIManager) {
    val (root, sections, sourceIndex, rowId, before) = pending ?: return
    pending = null
    if (!root.hasWindowFocus() || !root.isShown) return
    val rows = linkedMapOf<String, View>()
    for ((index, sectionId) in sections.ids.withIndex()) {
      val section = ReactFindViewUtil.findView(root, sectionId) ?: continue
      val sectionRows = rowsIn(section, sections.rowPrefix)
      if (index == sourceIndex && rowId in sectionRows) return
      rows.putAll(sectionRows)
    }
    val target = rows[rowId] ?: when {
      sourceIndex != 0 -> return
      rows.isEmpty() -> ReactFindViewUtil.findView(root, sections.titleId) ?: return
      else -> rows.values.elementAt(before.count { it in rows }.coerceAtMost(rows.size - 1))
    }
    if (target.isShown && !target.createAccessibilityNodeInfo().isAccessibilityFocused) {
      val bounds = Rect()
      target.getDrawingRect(bounds)
      target.requestRectangleOnScreen(bounds, true)
      target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
    }
  }

  private fun rowId(view: View, prefix: String): String? =
    (view.getTag(R.id.view_tag_native_id) as? String)?.takeIf { it.startsWith(prefix) }

  private fun rowsIn(section: View, prefix: String): Map<String, View> {
    val rows = linkedMapOf<String, View>()
    fun collect(view: View) {
      val id = rowId(view, prefix)
      if (id != null) {
        if (view.isShown) rows[id] = view
      } else if (view is ViewGroup) {
        for (index in 0 until view.childCount) collect(view.getChildAt(index))
      }
    }
    collect(section)
    return rows
  }

  override fun willDispatchViewUpdates(uiManager: UIManager) = Unit
  override fun didDispatchMountItems(uiManager: UIManager) = Unit
  override fun didScheduleMountItems(uiManager: UIManager) = Unit
}
