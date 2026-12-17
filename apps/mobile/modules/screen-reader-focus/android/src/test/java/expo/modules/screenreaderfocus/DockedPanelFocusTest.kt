package expo.modules.screenreaderfocus

import android.app.Activity
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.Window
import android.widget.LinearLayout
import android.widget.ScrollView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class DockedPanelFocusTest {
  @Test
  fun `one early Tab from Plan or List moves exactly one stop from Close`() {
    for (fromList in listOf(false, true)) checkDocking(fromList, earlyTabs = 1)
  }

  @Test
  fun `two early Tabs from Plan or List move to Done once their links arrive`() {
    for (fromList in listOf(false, true)) checkDocking(fromList, earlyTabs = 2)
  }

  @Test
  fun `docking alone leaves focus on Close and restores normal dispatch`() {
    for (fromList in listOf(false, true)) checkDocking(fromList, earlyTabs = 0)
  }

  @Test
  fun `missing forward links release Tab and report failed focus`() {
    checkDocking(fromList = true, earlyTabs = 1, linksArrive = false)
  }

  @Test
  fun `fallback only cancels an unclaimed key release`() {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val activity = controller.get()
      val window = activity.window
      val originalCallback = window.callback
      val handoff = DockedPanelFocus()
      val alerts = alertGroup(activity, handoff)
      val go = stop(alerts).apply { setOnClickListener {} }
      activity.setContentView(alerts)
      layout(window.decorView)
      assertTrue(go.requestFocus())

      confirm(alerts)
      handoff.discardUnclaimed(go.id + 1)
      assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
      handoff.discardUnclaimed(null)
      assertSame(originalCallback, window.callback)
      assertFalse(handoff.claim(go.id))

      confirm(alerts)
      assertTrue(handoff.claim(go.id))
      handoff.discardUnclaimed(go.id)
      assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
      assertSame(originalCallback, window.callback)
    }
  }

  private fun checkDocking(fromList: Boolean, earlyTabs: Int, linksArrive: Boolean = true) {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val activity = controller.get()
      val window = activity.window
      var tabsDelivered = 0
      val originalCallback = object : Window.Callback by window.callback {
        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
          if (event.keyCode == KeyEvent.KEYCODE_TAB && event.action == KeyEvent.ACTION_DOWN) {
            tabsDelivered++
            return true
          }
          return activity.dispatchKeyEvent(event)
        }
      }
      window.callback = originalCallback
      val root = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
      activity.setContentView(root)
      val tables = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
      val list = if (fromList) ScrollView(activity).also {
        it.addView(tables)
        root.addView(it, 200, 120)
        repeat(24) { stop(tables) }
      } else null
      if (list == null) root.addView(tables)
      val table = stop(tables)
      val handoff = DockedPanelFocus()
      val alerts = alertGroup(activity, handoff)
      root.addView(alerts)
      val go = stop(alerts)
      layout(window.decorView)
      assertTrue(go.requestFocus())
      var opened = false
      go.setOnClickListener {
        opened = true
        if (list != null) {
          assertTrue(table.requestFocus())
          list.scrollTo(0, table.top)
        }
      }
      assertFalse(handoff.claim(go.id))
      confirm(alerts)
      assertTrue(opened)
      if (list != null) {
        assertTrue(list.scrollY > 0)
        assertSame(table, root.findFocus())
      }
      root.removeView(alerts)
      if (earlyTabs > 0) {
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
      }
      assertTrue(handoff.claim(go.id))
      val looper = shadowOf(Looper.getMainLooper())
      looper.idleFor(Duration.ofMillis(1500))

      val panel = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
      root.addView(panel)
      val close = stop(panel)
      val decline = stop(panel)
      val take = stop(panel)
      val done = stop(panel)
      val order = listOf(close, take, done, decline)
      val focused = mutableListOf<View>()
      for (stop in order) {
        stop.setOnFocusChangeListener { view, hasFocus -> if (hasFocus) focused.add(view) }
      }
      var finished: Boolean? = null
      handoff.finish(go.id, order.map { it.id }) { finished = it }
      if (earlyTabs > 0) {
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_UP)))
      }
      if (earlyTabs > 1) {
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_UP)))
      }
      val decor = window.decorView
      layout(decor)
      decor.viewTreeObserver.dispatchOnPreDraw()
      assertNull(finished)

      looper.idleFor(Duration.ofMillis(600))
      assertNull(finished)
      assertEquals(0, tabsDelivered)
      if (!linksArrive) {
        looper.idleFor(Duration.ofMillis(1400))
        assertEquals(false, finished)
        assertSame(originalCallback, window.callback)
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
        assertEquals(1, tabsDelivered)
        return
      }

      order.zipWithNext().forEach { (from, to) -> from.nextFocusForwardId = to.id }
      decor.viewTreeObserver.dispatchOnPreDraw()

      assertEquals(true, finished)
      assertEquals(order.take(earlyTabs + 1), focused)
      assertSame(order[earlyTabs], root.findFocus())
      assertSame(originalCallback, window.callback)
      assertSame(order[earlyTabs + 1], root.findFocus().focusSearch(View.FOCUS_FORWARD))
    }
  }

  private fun alertGroup(activity: Activity, handoff: DockedPanelFocus) =
    object : LinearLayout(activity) {
      override fun dispatchKeyEvent(event: KeyEvent): Boolean =
        dispatchTabCycleKeyEvent(this, event, activity.window, handoff, null) {
          super.dispatchKeyEvent(event)
        }
    }

  private fun confirm(alerts: LinearLayout) {
    assertTrue(alerts.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_SPACE)))
    assertTrue(alerts.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_SPACE)))
  }

  private fun layout(decor: View) {
    decor.measure(
      View.MeasureSpec.makeMeasureSpec(800, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
    )
    decor.layout(0, 0, 800, 600)
  }

  private fun tab(action: Int) = KeyEvent(action, KeyEvent.KEYCODE_TAB)

  private fun stop(parent: LinearLayout) = View(parent.context).apply {
    id = View.generateViewId()
    isFocusableInTouchMode = true
    parent.addView(this, 40, 40)
  }
}
