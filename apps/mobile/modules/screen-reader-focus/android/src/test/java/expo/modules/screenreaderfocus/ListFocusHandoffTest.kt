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
    handoff.watch(1, "sending", "done")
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

  private fun section(id: String) = FrameLayout(context).apply {
    setTag(R.id.view_tag_native_id, id)
    root.addView(this)
  }

  private fun message(section: FrameLayout, id: String, focused: Boolean = false) =
    Row(context, focused).apply {
      tag = id
      setTag(R.id.react_test_id, id)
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
