package expo.modules.screenreaderfocus

import android.app.Activity
import android.view.KeyEvent
import android.view.View
import android.widget.LinearLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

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

  private fun checkDocking(fromList: Boolean, earlyTabs: Int) {
    Robolectric.buildActivity(Activity::class.java).setup().use { controller ->
      val activity = controller.get()
      val window = activity.window
      val originalCallback = window.callback
      val root = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
      activity.setContentView(root)
      val tables = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
      root.addView(tables)
      if (fromList) repeat(4) { stop(tables) }
      stop(tables)
      val alerts = LinearLayout(activity)
      root.addView(alerts)
      val go = stop(alerts)
      val handoff = DockedPanelFocus()

      assertTrue(go.requestFocus())
      assertTrue(handoff.begin(window, go))
      root.removeView(alerts)
      if (earlyTabs > 0) {
        assertTrue(window.callback.dispatchKeyEvent(tab(KeyEvent.ACTION_DOWN)))
      }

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
      decor.measure(
        View.MeasureSpec.makeMeasureSpec(800, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
      )
      decor.layout(0, 0, 800, 600)
      decor.viewTreeObserver.dispatchOnPreDraw()
      assertNull(finished)

      order.zipWithNext().forEach { (from, to) -> from.nextFocusForwardId = to.id }
      decor.viewTreeObserver.dispatchOnPreDraw()

      assertEquals(true, finished)
      assertEquals(order.take(earlyTabs + 1), focused)
      assertSame(order[earlyTabs], root.findFocus())
      assertSame(originalCallback, window.callback)
      assertSame(order[earlyTabs + 1], root.findFocus().focusSearch(View.FOCUS_FORWARD))
    }
  }

  private fun tab(action: Int) = KeyEvent(action, KeyEvent.KEYCODE_TAB)

  private fun stop(parent: LinearLayout) = View(parent.context).apply {
    id = View.generateViewId()
    isFocusableInTouchMode = true
    parent.addView(this, 40, 40)
  }
}
