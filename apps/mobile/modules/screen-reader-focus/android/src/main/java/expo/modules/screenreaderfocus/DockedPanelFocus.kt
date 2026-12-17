package expo.modules.screenreaderfocus

import android.view.KeyEvent
import android.view.View
import android.view.ViewTreeObserver
import android.view.Window

private const val HANDOFF_TIMEOUT_MS = 2000L

internal class DockedPanelFocus {
  private var handoff: Handoff? = null

  fun armOnConfirm(window: Window, opener: View, event: KeyEvent) {
    if (event.action != KeyEvent.ACTION_UP || event.isCanceled || !event.hasNoModifiers()) return
    when (event.keyCode) {
      KeyEvent.KEYCODE_SPACE, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_DPAD_CENTER -> Unit
      else -> return
    }
    if (!opener.isPressed || !opener.isEnabled || !opener.isClickable) return
    if (window.decorView.findFocus() !== opener || FocusKeeper.talkBackOn(opener.context)) return
    if (handoff?.claimed == true) return
    cancel()
    val pending = Handoff(window, window.callback, opener.id)
    handoff = pending
    window.callback = pending
    pending.restartTimeout()
  }

  fun claim(opener: Int): Boolean {
    val pending = handoff?.takeIf { it.opener == opener } ?: return false
    pending.claimed = true
    pending.restartTimeout()
    return true
  }

  fun finish(opener: Int, stops: List<Int>, completed: (Boolean) -> Unit) {
    val pending = handoff
    if (pending == null || pending.opener != opener || stops.isEmpty()) {
      completed(false)
      return
    }
    pending.finish(stops, completed)
  }

  fun cancel(opener: Int? = null) {
    handoff?.takeIf { opener == null || it.opener == opener }?.close(false)
  }

  fun discardUnclaimed(opener: Int?) {
    handoff?.takeIf { !it.claimed && (opener == null || it.opener == opener) }?.close(false)
  }

  private inner class Handoff(
    private val window: Window,
    private val previous: Window.Callback,
    val opener: Int,
  ) : Window.Callback by previous {
    private val decor: View = window.decorView
    private val expire = Runnable { close(false) }
    var claimed = false
    private var tabs = 0
    private var ready: ViewTreeObserver.OnPreDrawListener? = null
    private var completed: ((Boolean) -> Unit)? = null

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (handoff !== this || event.keyCode != KeyEvent.KEYCODE_TAB || !event.hasNoModifiers()) {
        return previous.dispatchKeyEvent(event)
      }
      if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 && !event.isCanceled) tabs++
      return true
    }

    fun restartTimeout() {
      decor.removeCallbacks(expire)
      decor.postDelayed(expire, HANDOFF_TIMEOUT_MS)
    }

    fun finish(stops: List<Int>, completed: (Boolean) -> Unit) {
      this.completed = completed
      restartTimeout()
      val listener = ViewTreeObserver.OnPreDrawListener {
        val closeButton = decor.findViewById<View>(stops.first())
        // Fabric can mount Close before applying the forward links in a later commit.
        val linked = stops.zipWithNext().all { (from, to) ->
          decor.findViewById<View>(from)?.nextFocusForwardId == to
        }
        if (linked && closeButton?.isLaidOut == true && closeButton.requestFocus()) {
          repeat(tabs) {
            decor.findFocus()?.focusSearch(View.FOCUS_FORWARD)?.requestFocus(View.FOCUS_FORWARD)
          }
          close(true)
        }
        true
      }
      ready = listener
      decor.viewTreeObserver.addOnPreDrawListener(listener)
      decor.invalidate()
    }

    fun close(focused: Boolean) {
      if (handoff !== this) return
      handoff = null
      decor.removeCallbacks(expire)
      ready?.let { if (decor.viewTreeObserver.isAlive) decor.viewTreeObserver.removeOnPreDrawListener(it) }
      if (window.callback === this) window.callback = previous
      completed?.invoke(focused)
    }
  }
}
