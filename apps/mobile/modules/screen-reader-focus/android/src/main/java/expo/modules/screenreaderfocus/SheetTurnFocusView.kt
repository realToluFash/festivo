package expo.modules.screenreaderfocus

import android.content.Context
import android.content.res.Configuration
import android.graphics.Rect
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewTreeObserver
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.R
import com.facebook.react.uimanager.util.ReactFindViewUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

class SheetTurnFocusView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal var headingId = ""
  internal var landscape = false
    set(value) {
      if (field == value) return
      field = value
      if (turn != null) invalidate()
    }
  internal var watching = false
    set(value) {
      if (field == value) return
      field = value
      cancelRestore()
      focusedId = if (value) currentStopId() else null
      orientation = resources.configuration.orientation
    }

  private var orientation = resources.configuration.orientation
  private var focusedId: String? = null
  private var turn: Turn? = null
  private var observer: ViewTreeObserver? = null
  private var holdingHeading = false
  private val restore = Runnable { restoreFocus() }
  private val endHold = Runnable { stopHolding() }
  private val returnToHeading = Runnable {
    stopHolding()
    if (watching && hasWindowFocus() && FocusKeeper.talkBackOn(context)) {
      focusedId = restoreSheetFocus(this, null, headingId)
    }
  }
  private val beforeDraw = ViewTreeObserver.OnPreDrawListener {
    val pending = turn
    // The native configuration arrives before React has committed the rotated sheet.
    if (pending != null && !pending.laidOut && hasWindowFocus() &&
      landscape == (orientation == Configuration.ORIENTATION_LANDSCAPE)
    ) {
      pending.laidOut = true
      postOnAnimation(restore)
    }
    true
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  // Fabric lays out the children. LinearLayout would put the list beside the head, outside the sheet.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    orientation = resources.configuration.orientation
    observer = viewTreeObserver.also { it.addOnPreDrawListener(beforeDraw) }
  }

  override fun onDetachedFromWindow() {
    observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(beforeDraw)
    observer = null
    cancelRestore()
    focusedId = null
    super.onDetachedFromWindow()
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    observeOrientation(newConfig.orientation)
    super.onConfigurationChanged(newConfig)
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus && turn != null) invalidate()
  }

  override fun requestSendAccessibilityEvent(child: View, event: AccessibilityEvent): Boolean {
    if (watching) observeOrientation(resources.configuration.orientation)
    if (watching && turn == null) {
      when (event.eventType) {
        AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED ->
          if (holdingHeading) returnFromStray() else focusedId = currentStopId()
        AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED ->
          if (!holdingHeading) focusedId = currentStopId()
      }
    }
    return super.requestSendAccessibilityEvent(child, event)
  }

  override fun dispatchHoverEvent(event: MotionEvent): Boolean {
    if (event.actionMasked != MotionEvent.ACTION_HOVER_EXIT) cancelRestore()
    return super.dispatchHoverEvent(event)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) cancelRestore()
    return super.dispatchTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.action == KeyEvent.ACTION_DOWN) cancelRestore()
    return super.dispatchKeyEvent(event)
  }

  private fun observeOrientation(next: Int) {
    if (next == orientation || next == Configuration.ORIENTATION_UNDEFINED) return
    orientation = next
    if (!watching || !FocusKeeper.talkBackOn(context)) {
      cancelRestore()
      focusedId = null
      return
    }
    // Focus events from a disappearing view must not replace the stop saved for the first turn.
    val pending = turn ?: Turn(focusedId)
    pending.laidOut = false
    turn = pending
    stopHolding()
    removeCallbacks(restore)
    invalidate()
  }

  private fun restoreFocus() {
    val pending = turn ?: return
    if (!hasWindowFocus()) {
      pending.laidOut = false
      return
    }
    turn = null
    focusedId = null
    if (!watching || !FocusKeeper.talkBackOn(context)) return
    focusedId = restoreSheetFocus(this, pending.stopId, headingId)
    if (focusedId == headingId && pending.stopId != headingId) holdHeading()
  }

  /** TalkBack can recover from the missing stop by itself and move on to the next one just after our move (sc-203043). */
  private fun holdHeading() {
    holdingHeading = true
    postDelayed(endHold, HOLD_MS)
  }

  private fun returnFromStray() {
    if (currentStopId() == headingId) return
    removeCallbacks(endHold)
    removeCallbacks(returnToHeading)
    postOnAnimation(returnToHeading)
  }

  private fun stopHolding() {
    if (!holdingHeading) return
    holdingHeading = false
    removeCallbacks(endHold)
    removeCallbacks(returnToHeading)
    focusedId = currentStopId()
  }

  private fun cancelRestore() {
    turn = null
    removeCallbacks(restore)
    stopHolding()
  }

  private fun currentStopId(): String? {
    var focused = FocusKeeper.focusedIn(this)
    while (focused != null && focused !== this) {
      val id = focused.getTag(R.id.view_tag_native_id) as? String
      if (id != null && speaks(focused)) return id
      focused = focused.parent as? View
    }
    return null
  }

  private data class Turn(val stopId: String?, var laidOut: Boolean = false)

  private companion object {
    // TalkBack's own swipes never reach the app as input, so a longer hold would undo a person's swipe.
    const val HOLD_MS = 300L
  }
}

internal fun restoreSheetFocus(root: View, previousId: String?, headingId: String): String? {
  fun focus(id: String): Boolean {
    val target = ReactFindViewUtil.findView(root, id) ?: return false
    if (!target.isShown || !speaks(target)) return false
    if (FocusKeeper.focusedIn(target) != null) return true
    val bounds = Rect()
    target.getDrawingRect(bounds)
    target.requestRectangleOnScreen(bounds, true)
    return target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
  }

  return when {
    previousId != null && focus(previousId) -> previousId
    previousId != headingId && focus(headingId) -> headingId
    else -> null
  }
}

private fun speaks(view: View): Boolean {
  val node = view.createAccessibilityNodeInfo()
  return !node.contentDescription.isNullOrBlank() || !node.text.isNullOrBlank()
}
