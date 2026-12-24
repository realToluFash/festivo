package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.Window
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import com.facebook.react.R
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ArrivalFocusGuardTest {
  private val controller = Robolectric.buildActivity(Activity::class.java).setup()
  private val activity = controller.get()
  private val window = activity.window
  private val page = FrameLayout(activity)
  private val original: Window.Callback = window.callback
  private var focused: View? = null
  private val guard = ArrivalFocusGuard { window }
  private lateinit var back: Node
  private lateinit var cancel: Node
  private lateinit var line: Node

  @Before
  fun setUp() {
    val accessibility = activity.getSystemService(AccessibilityManager::class.java)!!
    shadowOf(accessibility).setTouchExplorationEnabled(true)
    activity.setContentView(page)
    back = node("send.back")
    cancel = node("send.cancel")
    line = node("send.line")
    controller.windowFocusChanged(true)
    shadowOf(Looper.getMainLooper()).idle()
    focused = cancel
  }

  @After
  fun tearDown() {
    controller.close()
  }

  @Test
  fun `a late move to Back returns to the target once`() {
    guard.keep(cancel, "send.back")
    focused = back
    pass(100)
    assertEquals(1, cancel.focusRequests)
    assertSame(cancel, focused)
    assertSame(original, window.callback)

    focused = back
    pass(1000)
    assertEquals(1, cancel.focusRequests)
    assertSame(back, focused)
  }

  @Test
  fun `a move to Back 253 ms later is still caught`() {
    guard.keep(cancel, "send.back")
    pass(253)
    focused = back
    pass(100)
    assertSame(cancel, focused)
  }

  @Test
  fun `focus that stays put is never asked for again`() {
    guard.keep(cancel, "send.back")
    assertNotSame(original, window.callback)
    pass(1000)
    assertEquals(0, cancel.focusRequests)
    assertSame(original, window.callback)
  }

  @Test
  fun `a move to anything but Back is left alone`() {
    guard.keep(cancel, "send.back")
    focused = line
    pass(1000)
    assertEquals(0, cancel.focusRequests)
    assertSame(line, focused)
  }

  @Test
  fun `a move to Back after the watch ends is left alone`() {
    guard.keep(cancel, "send.back")
    pass(600)
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
  }

  @Test
  fun `a field being typed in is returned to when TalkBack moves once the keyboard settles`() {
    typeIn(cancel)
    guard.keepField(cancel, "send.back")
    pass(1000)
    focused = back
    pass(100)
    assertEquals(1, cancel.focusRequests)
    assertSame(cancel, focused)
    assertSame(original, window.callback)
  }

  @Test
  fun `a field TalkBack left before the watch began is returned to`() {
    typeIn(cancel)
    focused = back
    guard.keepField(cancel, "send.back")
    pass(100)
    assertSame(cancel, focused)
  }

  @Test
  fun `the watch on a field ends`() {
    typeIn(cancel)
    guard.keepField(cancel, "send.back")
    pass(1600)
    assertSame(original, window.callback)
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
  }

  @Test
  fun `a field without input focus is not watched`() {
    typeIn(line)
    guard.keepField(cancel, "send.back")
    assertSame(original, window.callback)
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
  }

  @Test
  fun `a touch or a key leaves focus on Back`() {
    val now = SystemClock.uptimeMillis()
    val hover = MotionEvent.obtain(now, now, MotionEvent.ACTION_HOVER_ENTER, 1f, 1f, 0)
      .apply { source = InputDevice.SOURCE_TOUCHSCREEN }
    val touch = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, 1f, 1f, 0)
    val inputs = listOf<(Window.Callback) -> Unit>(
      { it.dispatchGenericMotionEvent(hover) },
      { it.dispatchTouchEvent(touch) },
      { it.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_TAB)) },
    )
    for (input in inputs) {
      focused = cancel
      guard.keep(cancel, "send.back")
      input(window.callback)
      focused = back
      pass(1000)
      assertEquals(0, cancel.focusRequests)
      assertSame(original, window.callback)
    }
  }

  @Test
  fun `a target that has left the page is not focused`() {
    guard.keep(cancel, "send.back")
    page.removeView(cancel)
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
  }

  @Test
  fun `a cancelled guard moves nothing`() {
    guard.keep(cancel, "send.back")
    guard.cancel()
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
    assertSame(original, window.callback)
  }

  @Test
  fun `the countdown arrival returns from Back and still hands off at zero`() {
    val handoff = CountdownFocusHandoff(guard)
    page.removeView(cancel)
    focused = null
    handoff.watch(page.rootView, "send", "send.cancel", "send.bubble", waitForArrival = true)
    handoff.beforeMount()
    page.addView(cancel)
    val bubble = node("send.bubble")
    handoff.afterMount()

    handoff.arrive("send")
    focused = back
    pass(100)
    assertEquals(2, cancel.focusRequests)
    assertSame(cancel, focused)

    handoff.beforeMount()
    page.removeView(cancel)
    handoff.afterMount()
    pass(1000)
    assertEquals(1, bubble.focusRequests)
    assertSame(bubble, focused)
  }

  @Test
  fun `a countdown arrival that leaves the person's focus alone sets no guard`() {
    val handoff = CountdownFocusHandoff(guard)
    page.removeView(cancel)
    focused = null
    handoff.watch(page.rootView, "send", "send.cancel", "send.bubble", waitForArrival = true)
    focused = line
    handoff.beforeMount()
    page.addView(cancel)
    handoff.afterMount()

    handoff.arrive("send")
    focused = back
    pass(1000)
    assertEquals(0, cancel.focusRequests)
    assertSame(back, focused)
  }

  private fun typeIn(field: View) {
    field.isFocusableInTouchMode = true
    assertTrue(field.requestFocus())
  }

  private fun pass(millis: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(millis))

  private fun node(id: String) = Node(activity).apply {
    setTag(R.id.view_tag_native_id, id)
    page.addView(this)
  }

  private inner class Node(context: Context) : View(context) {
    var focusRequests = 0

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
      super.onInitializeAccessibilityNodeInfo(info)
      info.isAccessibilityFocused = focused === this
    }

    override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
      if (action != AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS) return false
      focusRequests++
      focused = this
      return true
    }
  }
}
