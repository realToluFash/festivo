package expo.modules.screenreaderfocus

import android.graphics.Rect
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.bridge.UIManager
import com.facebook.react.bridge.UIManagerListener
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.uimanager.util.ReactFindViewUtil
import java.lang.ref.WeakReference

@OptIn(UnstableReactNativeAPI::class)
internal class CountdownFocusHandoff(private val arrivalGuard: ArrivalFocusGuard) {
  private class Countdown(
    val key: String,
    val root: WeakReference<View>,
    val confirmedOn: WeakReference<View>,
    val cancelId: String,
    val bubbleId: String,
    var waitingForArrival: Boolean,
    var mayFocusCancel: Boolean = true,
    var sawCancel: Boolean = false,
    var countdownHeldFocus: Boolean = false,
  )

  private var countdown: Countdown? = null

  fun watch(root: View, key: String, cancelId: String, bubbleId: String, waitForArrival: Boolean = false) {
    if (!root.hasWindowFocus() || !FocusKeeper.talkBackOn(root.context)) return
    countdown = Countdown(key, WeakReference(root), WeakReference(FocusKeeper.focusedIn(root)), cancelId, bubbleId, waitForArrival)
  }

  fun stop(key: String) {
    if (countdown?.key != key) return
    countdown = null
    arrivalGuard.cancel()
  }

  fun arrive(key: String) {
    val active = countdown ?: return
    if (active.key != key || !active.waitingForArrival) return
    active.waitingForArrival = false
    if (!active.sawCancel || !active.mayFocusCancel) return
    val root = active.root.get() ?: return
    if (!root.hasWindowFocus() || !FocusKeeper.talkBackOn(root.context)) return
    if (holdsFocus(root, "${active.key}.line")) return
    val cancel = ReactFindViewUtil.findView(root, active.cancelId) ?: return
    focus(cancel)
    if (holdsFocus(root, active.cancelId)) arrivalGuard.keep(cancel, "${active.key}.back")
  }

  // Fabric can remove a focused countdown control before JavaScript hears about the mount.
  val listener = object : UIManagerListener {
    override fun willMountItems(uiManager: UIManager) = beforeMount()
    override fun didMountItems(uiManager: UIManager) = afterMount()
    override fun willDispatchViewUpdates(uiManager: UIManager) = Unit
    override fun didDispatchMountItems(uiManager: UIManager) = Unit
    override fun didScheduleMountItems(uiManager: UIManager) = Unit
  }

  internal fun beforeMount() {
    val active = countdown ?: return
    val root = active.root.get()
    if (root == null || !root.hasWindowFocus() || !FocusKeeper.talkBackOn(root.context)) {
      countdown = null
      return
    }

    if (!active.sawCancel && active.mayFocusCancel) {
      val focused = FocusKeeper.focusedIn(root)
      if (focused != null && focused !== active.confirmedOn.get()) active.mayFocusCancel = false
    }
    active.countdownHeldFocus = active.sawCancel && (
      holdsFocus(root, active.cancelId) || holdsFocus(root, "${active.key}.line")
    )
  }

  internal fun afterMount() {
    val active = countdown ?: return
    val root = active.root.get() ?: return
    val cancel = ReactFindViewUtil.findView(root, active.cancelId)

    if (cancel != null) {
      if (active.sawCancel) return
      active.sawCancel = true
      if (active.mayFocusCancel && !active.waitingForArrival) focus(cancel)
    } else if (active.sawCancel) {
      countdown = null
      if (active.countdownHeldFocus) ReactFindViewUtil.findView(root, active.bubbleId)?.let(::focus)
    }
  }

  private fun holdsFocus(root: View, id: String): Boolean =
    ReactFindViewUtil.findView(root, id)?.createAccessibilityNodeInfo()?.isAccessibilityFocused == true

  private fun focus(view: View) {
    if (!view.isShown || view.createAccessibilityNodeInfo().isAccessibilityFocused) return
    val bounds = Rect()
    view.getDrawingRect(bounds)
    view.requestRectangleOnScreen(bounds, true)
    view.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
  }
}
