package expo.modules.screenreaderfocus

import android.content.Context
import android.os.Bundle
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import com.facebook.react.R
import com.facebook.react.bridge.UIManager
import com.facebook.react.common.annotations.UnstableReactNativeAPI
import java.lang.reflect.Proxy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@OptIn(UnstableReactNativeAPI::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ListFocusHandoffTest {
  private val context = RuntimeEnvironment.getApplication()
  private val root = object : FrameLayout(context) {
    override fun hasWindowFocus() = true
    override fun isShown() = true
  }
  private val sending = section("sending")
  private val handoff = ListFocusHandoff()
  private val uiManager = Proxy.newProxyInstance(
    UIManager::class.java.classLoader,
    arrayOf(UIManager::class.java),
  ) { _, method, args ->
    check(method.name == "resolveView" && args.single() == 1)
    root
  } as UIManager

  @Before
  fun setUp() {
    val accessibility = context.getSystemService(AccessibilityManager::class.java)!!
    shadowOf(accessibility).setTouchExplorationEnabled(true)
    handoff.watch(1, listOf("sending", "needs", "scheduled", "done"), "message.", "title")
  }

  @Test
  fun `focus follows only the replacement row when Done first appears`() {
    val old = message(sending, "message", focused = true)
    handoff.willMountItems(uiManager)
    sending.removeView(old)
    val new = message(section("done"), "message")

    handoff.didMountItems(uiManager)
    handoff.willMountItems(uiManager)
    handoff.didMountItems(uiManager)

    assertEquals(1, new.focusRequests)
  }

  @Test
  fun `focus follows the matching row when Done already has a row`() {
    val old = message(sending, "message", focused = true)
    val done = section("done")
    val other = message(done, "other")
    handoff.willMountItems(uiManager)
    sending.removeView(old)
    val new = message(done, "message")

    handoff.didMountItems(uiManager)

    assertEquals(1, new.focusRequests)
    assertEquals(0, other.focusRequests)
  }

  @Test
  fun `focus follows a follow-up from Needs you into Done`() {
    for (doneHasRow in listOf(false, true)) {
      val needs = section("needs")
      val old = message(needs, "message", focused = true)
      handoff.willMountItems(uiManager)
      needs.removeView(old)
      val done = section("done")
      val heading = node(root, "done-heading")
      val other = if (doneHasRow) message(done, "other") else null
      val new = message(done, "message")

      handoff.didMountItems(uiManager)
      handoff.willMountItems(uiManager)
      handoff.didMountItems(uiManager)

      assertEquals(1, new.focusRequests)
      assertEquals(0, heading.focusRequests)
      assertEquals(0, other?.focusRequests ?: 0)
      root.removeView(needs)
      root.removeView(done)
      root.removeView(heading)
    }
  }

  @Test
  fun `focus stays on a row the host chose while a follow-up leaves Needs you`() {
    for (container in listOf("needs", "conversation")) {
      val needs = section("needs")
      val holder = if (container == "needs") needs else section(container)
      val elsewhere = message(holder, "elsewhere", focused = true)
      val old = message(needs, "message")
      handoff.willMountItems(uiManager)
      needs.removeView(old)
      val done = section("done")
      val new = message(done, "message")

      handoff.didMountItems(uiManager)

      assertEquals(0, new.focusRequests)
      assertSame(elsewhere, FocusKeeper.focusedIn(root))
      root.removeView(needs)
      root.removeView(holder)
      root.removeView(done)
    }
  }

  @Test
  fun `a row that leaves Needs you without returning takes nothing else`() {
    val needs = section("needs")
    val old = message(needs, "message", focused = true)
    val next = message(section("done"), "next")

    handoff.willMountItems(uiManager)
    needs.removeView(old)
    handoff.didMountItems(uiManager)

    assertEquals(0, next.focusRequests)
  }

  @Test
  fun `focus stays on a different sending row or in the conversation`() {
    for (container in listOf(sending, section("conversation"))) {
      val elsewhere = message(container, "elsewhere", focused = true)
      val old = message(sending, "message")
      handoff.willMountItems(uiManager)
      sending.removeView(old)
      val done = section("done")
      val new = message(done, "message")

      handoff.didMountItems(uiManager)

      assertEquals(0, new.focusRequests)
      assertSame(elsewhere, FocusKeeper.focusedIn(root))
      container.removeView(elsewhere)
      root.removeView(done)
    }
  }

  @Test
  fun `a cancelled New row hands focus to the next message across a heading`() {
    val above = message(sending, "above")
    val cancelled = message(sending, "cancelled", focused = true)
    val heading = node(root, "scheduled-heading")
    val next = message(section("scheduled"), "next")
    val done = message(section("done"), "done")

    handoff.willMountItems(uiManager)
    sending.removeView(cancelled)
    handoff.didMountItems(uiManager)
    handoff.didMountItems(uiManager)

    assertEquals(1, next.focusRequests)
    assertEquals(0, heading.focusRequests)
    assertEquals(0, above.focusRequests)
    assertEquals(0, done.focusRequests)
  }

  @Test
  fun `a cancelled last New row hands focus to the previous message`() {
    val title = node(root, "title")
    val above = message(sending, "above")
    val cancelled = message(sending, "cancelled", focused = true)

    handoff.willMountItems(uiManager)
    sending.removeView(cancelled)
    handoff.didMountItems(uiManager)

    assertEquals(1, above.focusRequests)
    assertEquals(0, title.focusRequests)
  }

  @Test
  fun `a cancelled only New row hands focus to the page title`() {
    val title = node(root, "title")
    val shortcut = node(root, "message.automatic-shortcut")
    message(sending, "cancelled", focused = true)

    handoff.willMountItems(uiManager)
    root.removeView(sending)
    handoff.didMountItems(uiManager)

    assertEquals(1, title.focusRequests)
    assertEquals(0, shortcut.focusRequests)
  }

  @Test
  fun `a cancelled Send now row takes its focus back to Scheduled`() {
    val old = message(sending, "returning", focused = true)
    val scheduled = section("scheduled")
    val other = message(scheduled, "other")

    handoff.willMountItems(uiManager)
    sending.removeView(old)
    val returning = message(scheduled, "returning")
    handoff.didMountItems(uiManager)

    assertEquals(1, returning.focusRequests)
    assertEquals(0, other.focusRequests)
  }

  @Test
  fun `a cancelled follow-up hands focus to the next message even when its conversation remains`() {
    val cancelled = message(sending, "follow-up", focused = true)
    val next = message(section("scheduled"), "next")
    val done = section("done")

    handoff.willMountItems(uiManager)
    sending.removeView(cancelled)
    val earlierSend = message(done, "original")
    handoff.didMountItems(uiManager)

    assertEquals(1, next.focusRequests)
    assertEquals(0, earlierSend.focusRequests)
  }

  @Test
  fun `a cancellation keeps focus on a heading that already held it`() {
    val cancelled = message(sending, "cancelled")
    val heading = node(root, "done-heading", focused = true)
    val done = message(section("done"), "done")

    handoff.willMountItems(uiManager)
    sending.removeView(cancelled)
    handoff.didMountItems(uiManager)

    assertEquals(0, done.focusRequests)
    assertSame(heading, FocusKeeper.focusedIn(root))
  }

  private fun section(id: String) = FrameLayout(context).apply {
    setTag(R.id.view_tag_native_id, id)
    root.addView(this)
  }

  private fun message(section: FrameLayout, id: String, focused: Boolean = false) =
    node(section, "message.$id", focused)

  private fun node(section: FrameLayout, id: String, focused: Boolean = false) =
    Row(context, focused).apply {
      setTag(R.id.view_tag_native_id, id)
      section.addView(this)
    }

  private class Row(context: Context, private var focused: Boolean) : View(context) {
    var focusRequests = 0

    override fun isShown() = true

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
      super.onInitializeAccessibilityNodeInfo(info)
      info.isAccessibilityFocused = focused
    }

    override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
      if (action != AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS) return false
      focusRequests++
      focused = true
      return true
    }
  }
}
