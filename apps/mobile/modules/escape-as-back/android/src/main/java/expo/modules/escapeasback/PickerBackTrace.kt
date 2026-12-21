package expo.modules.escapeasback

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import android.view.Window
import androidx.core.content.ContextCompat

internal enum class PickerBackEvent {
  ATTACHED,
  TOUCH_UP,
  ACCESSIBILITY_CLICK,
  PRE_IME,
  WINDOW,
  WINDOW_KEYS,
  DISPATCHER,
  LEAVING,
  RELEASE_HELD,
  FOCUS,
  DETACHED,
  PASS_TO_ACTIVITY,
  ACTIVITY_KEY,
  ACTIVITY_FOCUS,
}

internal object PickerBackTrace {
  private const val CAPACITY = 128
  private const val TAG = "SoirelyPickerBack"
  private const val DUMP_ACTION = "com.soirely.app.DUMP_PICKER_BACK_TRACE"

  class Entry {
    var kind = PickerBackEvent.TOUCH_UP
    var at = 0L
    var viewId = 0
    var backBeneath = false
    var keyAction = -1
    var keyDownAt = NEVER
    var keyAt = NEVER
    var canceled = false
    var detail = false
    var keysVisible = false
    var heldAt = NEVER
    var lastTap = NEVER
    var asksOnKeys = false
    var leaving = false
    var keysBack = false
    var keysToScreen = false
    var passingBack = false

    fun format(): String = buildString {
      when (kind) {
        PickerBackEvent.ACTIVITY_KEY -> {
          append("now=$at $kind action=$keyAction down=$keyDownAt at=$keyAt canceled=$canceled")
          return@buildString
        }
        PickerBackEvent.ACTIVITY_FOCUS -> {
          append("now=$at $kind hasFocus=$detail")
          return@buildString
        }
        else -> Unit
      }
      append("view=$viewId backBeneath=$backBeneath now=$at $kind")
      if (keyAction >= 0) append(" action=$keyAction down=$keyDownAt at=$keyAt canceled=$canceled")
      when (kind) {
        PickerBackEvent.PRE_IME -> append(" taken=$detail keysUp=$keysVisible")
        PickerBackEvent.DISPATCHER -> append(" keysUp=$detail")
        PickerBackEvent.FOCUS -> append(" hasFocus=$detail")
        PickerBackEvent.RELEASE_HELD -> append(" due=$detail")
        else -> Unit
      }
      append(" heldAt=$heldAt lastTap=$lastTap asksOnKeys=$asksOnKeys leaving=$leaving")
      append(" keysBack=$keysBack keysToScreen=$keysToScreen passingBack=$passingBack")
    }
  }

  private val entries = Array(CAPACITY) { Entry() }
  private var next = 0
  private var size = 0
  private var registered = false

  fun nextEntry(): Entry {
    val entry = entries[next]
    next = (next + 1) % CAPACITY
    if (size < CAPACITY) size++
    return entry
  }

  fun observeActivityWindow(window: Window) {
    val callback = window.callback ?: return
    if (callback !is ActivityBackTrace) window.callback = ActivityBackTrace(callback)
  }

  private class ActivityBackTrace(private val inner: Window.Callback) : Window.Callback by inner {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (event.keyCode == KeyEvent.KEYCODE_BACK) {
        val entry = nextEntry()
        entry.kind = PickerBackEvent.ACTIVITY_KEY
        entry.at = SystemClock.uptimeMillis()
        entry.keyAction = event.action
        entry.keyDownAt = event.downTime
        entry.keyAt = event.eventTime
        entry.canceled = event.isCanceled
      }
      return inner.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
      val entry = nextEntry()
      entry.kind = PickerBackEvent.ACTIVITY_FOCUS
      entry.at = SystemClock.uptimeMillis()
      entry.detail = hasFocus
      inner.onWindowFocusChanged(hasFocus)
    }
  }

  fun registerDumpReceiver(application: Context) {
    if (registered) return
    ContextCompat.registerReceiver(
        application,
        object : BroadcastReceiver() {
          override fun onReceive(context: Context, intent: Intent) {
            Log.i(TAG, "BEGIN picker Back trace ($size events)")
            val oldest = (next + CAPACITY - size) % CAPACITY
            repeat(size) { offset -> Log.i(TAG, entries[(oldest + offset) % CAPACITY].format()) }
            Log.i(TAG, "END picker Back trace")
            size = 0
          }
        },
        IntentFilter(DUMP_ACTION),
        "android.permission.DUMP",
        null,
        ContextCompat.RECEIVER_EXPORTED,
    )
    registered = true
  }
}
