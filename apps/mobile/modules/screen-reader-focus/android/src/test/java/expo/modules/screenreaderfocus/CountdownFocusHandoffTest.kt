package expo.modules.screenreaderfocus

import android.content.Context
import android.os.Bundle
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import com.facebook.react.R
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CountdownFocusHandoffTest {
  private val context = RuntimeEnvironment.getApplication()
  private val root = object : FrameLayout(context) {
    override fun hasWindowFocus() = true
    override fun isShown() = true
  }
  private var focused: View? = null
  private val handoff = CountdownFocusHandoff(ArrivalFocusGuard { null })
  private val confirm = node("confirm")
  private val row = node("counting row")

  @Before
  fun setUp() {
    val accessibility = context.getSystemService(AccessibilityManager::class.java)!!
    shadowOf(accessibility).setTouchExplorationEnabled(true)
    focused = confirm
    handoff.watch(root, "send", "cancel", "bubble")
  }

  @Test
  fun `Cancel takes focus once and keeps it when the conversation read lands`() {
    val (cancel, _) = open()
    mount {}

    assertEquals(1, cancel.focusRequests)
    assertEquals(cancel, focused)
  }

  @Test
  fun `a pushed conversation waits for its own arrival before moving to Cancel once`() {
    handoff.watch(root, "send", "cancel", "bubble", waitForArrival = true)
    val (cancel, bubble) = open()
    handoff.arrive("previous-send")
    mount {}
    assertEquals(0, cancel.focusRequests)

    focused = node("back to messages")
    handoff.arrive("send")
    handoff.arrive("send")
    mount {}
    assertEquals(1, cancel.focusRequests)
    assertEquals(cancel, focused)

    mount { root.removeView(cancel) }
    assertEquals(1, bubble.focusRequests)
    assertEquals(bubble, focused)
  }

  @Test
  fun `arrival preserves focus on the countdown line and still hands off at zero`() {
    handoff.watch(root, "send", "cancel", "bubble", waitForArrival = true)
    val (cancel, bubble) = open()
    val line = node("send.line")
    focused = line

    handoff.arrive("send")

    assertEquals(0, cancel.focusRequests)
    assertEquals(line, focused)

    mount {
      root.removeView(line)
      root.removeView(cancel)
    }
    mount {}

    assertEquals(1, bubble.focusRequests)
    assertEquals(bubble, focused)
  }

  @Test
  fun `arrival respects a focus move in the confirmation sheet before the send response`() {
    handoff.watch(root, "send", "cancel", "bubble", waitForArrival = true)
    focused = row
    val (cancel, _) = open()

    handoff.arrive("send")

    assertEquals(0, cancel.focusRequests)
    assertEquals(row, focused)
  }

  @Test
  fun `arrival after Cancel has gone moves no focus`() {
    handoff.watch(root, "send", "cancel", "bubble", waitForArrival = true)
    val (cancel, bubble) = open()
    mount { root.removeView(cancel) }

    handoff.arrive("send")

    assertEquals(0, cancel.focusRequests)
    assertEquals(0, bubble.focusRequests)
  }

  @Test
  fun `a move to the row before the response suppresses the initial move`() {
    focused = row
    val (cancel, bubble) = open()
    mount {}
    mount { root.removeView(cancel) }

    assertEquals(row, focused)
    assertEquals(0, cancel.focusRequests)
    assertEquals(0, bubble.focusRequests)
  }

  @Test
  fun `a row reached during one mount remains focused when Cancel appears in the next`() {
    mount {}
    focused = row
    val (cancel, _) = open()
    mount {}

    assertEquals(row, focused)
    assertEquals(0, cancel.focusRequests)
  }

  @Test
  fun `zero moves focus from Cancel to its own bubble once`() {
    val other = node("other-bubble")
    val (cancel, bubble) = open()
    mount { root.removeView(cancel) }
    mount {}

    assertEquals(bubble, focused)
    assertEquals(1, bubble.focusRequests)
    assertEquals(0, other.focusRequests)
  }

  @Test
  fun `zero moves focus from the phone countdown line to its own bubble once`() {
    val other = node("other-bubble")
    val (cancel, bubble) = open()
    val line = node("send.line")
    focused = line

    mount {}
    assertEquals(line, focused)

    mount {
      root.removeView(line)
      root.removeView(cancel)
      node("sending")
    }
    mount {}

    assertEquals(bubble, focused)
    assertEquals(1, bubble.focusRequests)
    assertEquals(0, other.focusRequests)
  }

  @Test
  fun `the phone message time keeps focus when the countdown line and Cancel disappear`() {
    val (cancel, bubble) = open()
    val line = node("send.line")
    val time = node("message time")
    focused = time

    mount {
      root.removeView(line)
      root.removeView(cancel)
    }

    assertEquals(time, focused)
    assertEquals(0, bubble.focusRequests)
  }

  @Test
  fun `a move off Cancel survives the conversation read and zero`() {
    val (cancel, bubble) = open()
    focused = row
    mount {}
    mount { root.removeView(cancel) }

    assertEquals(row, focused)
    assertEquals(1, cancel.focusRequests)
    assertEquals(0, bubble.focusRequests)
  }

  private fun open(): Pair<Node, Node> {
    lateinit var cancel: Node
    lateinit var bubble: Node
    mount {
      root.removeView(confirm)
      cancel = node("cancel")
      bubble = node("bubble")
    }
    return cancel to bubble
  }

  private fun mount(change: () -> Unit) {
    handoff.beforeMount()
    change()
    handoff.afterMount()
  }

  private fun node(id: String) = Node(context).apply {
    setTag(R.id.view_tag_native_id, id)
    root.addView(this)
  }

  private inner class Node(context: Context) : View(context) {
    var focusRequests = 0

    override fun isShown() = true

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
