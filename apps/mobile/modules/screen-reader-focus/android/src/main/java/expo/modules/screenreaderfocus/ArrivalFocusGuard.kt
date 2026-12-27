package expo.modules.screenreaderfocus

import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.Window
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.uimanager.util.ReactFindViewUtil

/** TalkBack can apply a first control it picked before our focus move just after that move lands (sc-203113). */
internal class ArrivalFocusGuard(private val window: () -> Window?) {
  private var active: Guard? = null

  /** Opening the keyboard is a window change to TalkBack, which can pick the window's first control once it settles (sc-204291). */
  fun keepField(field: View, strayId: String) {
    if (field.hasFocus()) keep(field, strayId, KEYBOARD_WATCH_MS)
  }

  fun keep(target: View, strayId: String, watchMs: Long = WATCH_MS) {
    cancel()
    val window = window() ?: return
    if (target.rootView !== window.decorView || !FocusKeeper.talkBackOn(target.context)) return
    active = Guard(window, window.callback ?: return, target, strayId, watchMs).also { it.start() }
  }

  fun cancel() {
    active?.close()
  }

  private inner class Guard(
    private val window: Window,
    private val previous: Window.Callback,
    private val target: View,
    private val strayId: String,
    private val watchMs: Long,
  ) : Window.Callback by previous {
    private val decor = window.decorView
    private var waited = 0L
    private val check = Runnable { check() }

    fun start() {
      window.callback = this
      decor.postDelayed(check, CHECK_MS)
    }

    fun close() {
      if (active !== this) return
      active = null
      decor.removeCallbacks(check)
      if (window.callback === this) window.callback = previous
    }

    // A touch or a key is the person's own move, so focus stays where it takes them.
    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
      close()
      return previous.dispatchGenericMotionEvent(event)
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
      close()
      return previous.dispatchTouchEvent(event)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      close()
      return previous.dispatchKeyEvent(event)
    }

    private fun check() {
      if (active !== this) return
      waited += CHECK_MS
      if (!target.isAttachedToWindow || !target.isShown || !decor.hasWindowFocus()) {
        close()
        return
      }
      if (FocusKeeper.focusedIn(target) == null && strayHoldsFocus()) {
        close()
        target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
        return
      }
      if (waited >= watchMs) close() else decor.postDelayed(check, CHECK_MS)
    }

    private fun strayHoldsFocus() =
      ReactFindViewUtil.findView(decor, strayId)?.let(FocusKeeper::focusedIn) != null
  }

  private companion object {
    const val CHECK_MS = 50L
    const val WATCH_MS = 500L
    const val KEYBOARD_WATCH_MS = 1500L
  }
}
